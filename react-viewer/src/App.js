import React, { useEffect, useRef, useState } from "react";
import * as signalR from "@microsoft/signalr";

function App() {
  const canvasRef = useRef(null);
  const videoRef = useRef(null);
  const connectionRef = useRef(null);
  const peerConnectionRef = useRef(null);
  const [status, setStatus] = useState("Conectando...");

  useEffect(() => {
    initConnection();

    return () => {
      if (peerConnectionRef.current) {
        peerConnectionRef.current.close();
      }
      if (connectionRef.current) {
        connectionRef.current.stop();
      }
    };
  }, []);

  const initConnection = async () => {
    const connection = new signalR.HubConnectionBuilder()
      .withUrl("http://localhost:5000/signaling")
      .withAutomaticReconnect()
      .build();

    connectionRef.current = connection;

    connection.on("offer", async (offer) => {
      console.log("Offer recebido do sender");
      setStatus("Recebendo stream...");
      await handleOffer(offer);
    });

    connection.on("ice-candidate", async (candidate) => {
      if (candidate && peerConnectionRef.current) {
        await peerConnectionRef.current.addIceCandidate(
          new RTCIceCandidate(candidate)
        );
      }
    });

    try {
      await connection.start();
      console.log("Conectado ao servidor SignalR");
      await connection.invoke("Register", "receiver");
      setStatus("Aguardando sender...");
    } catch (error) {
      console.error("Erro ao conectar:", error);
      setStatus("Erro na conexão");
      setTimeout(initConnection, 2000);
    }
  };

  const handleOffer = async (offer) => {
    const configuration = {
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    };

    const peerConnection = new RTCPeerConnection(configuration);
    peerConnectionRef.current = peerConnection;

    peerConnection.ontrack = (event) => {
      console.log("Stream recebido");
      setStatus("Conectado - Recebendo vídeo");

      const stream = event.streams[0];
      videoRef.current.srcObject = stream;

      videoRef.current.onloadedmetadata = () => {
        videoRef.current.play();
        renderCanvas();
      };
    };

    peerConnection.onicecandidate = (event) => {
      if (event.candidate) {
        connectionRef.current.invoke(
          "SendIceCandidate",
          event.candidate,
          "sender"
        );
      }
    };

    await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));

    const answer = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answer);

    await connectionRef.current.invoke("SendAnswer", answer);
  };

  const renderCanvas = () => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    const ctx = canvas.getContext("2d");

    const render = () => {
      if (video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      }
      requestAnimationFrame(render);
    };

    render();
  };

  return (
    <div>
      <p>{status}</p>
      <canvas ref={canvasRef} style={{ width: "100%", height: "auto" }} />
      <video ref={videoRef} style={{ display: "none" }} />
    </div>
  );
}

export default App;
