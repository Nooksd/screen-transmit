let connection;
let peerConnection;

const configuration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
};

const statusEl = document.getElementById("status");

function updateStatus(msg) {
  console.log(msg);
  statusEl.textContent = msg;
  statusEl.style.background = msg.includes("Erro")
    ? "#ffcccc"
    : msg.includes("Conectado")
    ? "#ccffcc"
    : "#ffffff";
}

async function connectToServer() {
  try {
    updateStatus("Conectando ao servidor SignalR...");

    // Usando SignalR global do CDN
    connection = new signalR.HubConnectionBuilder()
      .withUrl("http://localhost:5000/signaling")
      .withAutomaticReconnect()
      .build();

    connection.on("receiver-ready", async () => {
      updateStatus("Receiver pronto, iniciando captura");
      await startCapture();
    });

    connection.on("answer", async (answer) => {
      updateStatus("Answer recebido do receiver");
      try {
        await peerConnection.setRemoteDescription(
          new RTCSessionDescription(answer)
        );
        updateStatus("Remote description configurado");
      } catch (error) {
        updateStatus("Erro ao configurar answer: " + error.message);
      }
    });

    connection.on("ice-candidate", async (candidate) => {
      if (candidate && peerConnection) {
        try {
          await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
          console.log("ICE candidate adicionado");
        } catch (error) {
          console.error("Erro ao adicionar ICE candidate:", error);
        }
      }
    });

    connection.onreconnecting(() => {
      updateStatus("Reconectando ao servidor...");
    });

    connection.onreconnected(() => {
      updateStatus("Reconectado ao servidor");
    });

    await connection.start();
    updateStatus("Conectado ao servidor SignalR");

    // Registrar como sender
    await connection.invoke("Register", "sender");
    updateStatus("Registrado como sender");
  } catch (err) {
    updateStatus("Erro de conexão: " + err.message);
    console.error("Connection error:", err);

    // Tentar reconectar após 5 segundos
    setTimeout(connectToServer, 5000);
  }
}

async function startCapture() {
  try {
    updateStatus("Obtendo sources de tela...");

    const sources = await window.electronAPI.getSources();

    if (!sources || sources.length === 0) {
      updateStatus("Nenhuma tela encontrada");
      return;
    }

    // Encontrar a tela principal (geralmente a primeira)
    const screen = sources[0];
    updateStatus(`Capturando: ${screen.name}`);

    const constraints = {
      audio: false,
      video: {
        mandatory: {
          chromeMediaSource: "desktop",
          chromeMediaSourceId: screen.id,
          minWidth: 1280,
          minHeight: 720,
          maxWidth: 1920,
          maxHeight: 1080,
          maxFrameRate: 30,
        },
      },
    };

    updateStatus("Solicitando stream de tela...");
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    updateStatus("Stream obtido com sucesso");

    // Criar conexão peer
    peerConnection = new RTCPeerConnection(configuration);

    // Adicionar tracks do stream
    stream.getTracks().forEach((track) => {
      peerConnection.addTrack(track, stream);
      console.log(`Track ${track.kind} adicionada`);
    });

    // Configurar codec preferencial (H.264)
    const transceivers = peerConnection.getTransceivers();
    transceivers.forEach((transceiver) => {
      if (transceiver.sender && transceiver.sender.track?.kind === "video") {
        const capabilities = RTCRtpSender.getCapabilities("video");
        const h264Codec = capabilities.codecs.find(
          (codec) => codec.mimeType === "video/H264"
        );
        if (h264Codec) {
          transceiver.setCodecPreferences([h264Codec]);
          updateStatus("Codec H.264 configurado");
        }
      }
    });

    // Handler de ICE candidates
    peerConnection.onicecandidate = (event) => {
      if (event.candidate && connection) {
        connection
          .invoke("SendIceCandidate", event.candidate, "receiver")
          .catch((err) => console.error("Erro ao enviar ICE candidate:", err));
      }
    };

    // Monitorar estado da conexão
    peerConnection.onconnectionstatechange = () => {
      const state = peerConnection.connectionState;
      updateStatus(`Estado WebRTC: ${state}`);

      if (state === "connected") {
        updateStatus("✅ Transmissão ativa!");
      } else if (state === "failed" || state === "disconnected") {
        updateStatus(`❌ Conexão WebRTC ${state}. Tentando recapturar...`);
        setTimeout(startCapture, 3000);
      }
    };

    peerConnection.oniceconnectionstatechange = () => {
      console.log("ICE connection state:", peerConnection.iceConnectionState);
    };

    // Criar e enviar offer
    updateStatus("Criando offer...");
    const offer = await peerConnection.createOffer({
      offerToReceiveAudio: false,
      offerToReceiveVideo: false,
    });

    await peerConnection.setLocalDescription(offer);
    updateStatus("Offer criado, enviando para receiver...");

    await connection.invoke("SendOffer", offer);
    updateStatus("Offer enviado, aguardando answer...");
  } catch (error) {
    updateStatus("Erro na captura: " + error.message);
    console.error("Capture error:", error);

    // Tentar novamente após 3 segundos
    setTimeout(startCapture, 3000);
  }
}

// Iniciar conexão quando a página carregar
document.addEventListener("DOMContentLoaded", () => {
  connectToServer();
});
