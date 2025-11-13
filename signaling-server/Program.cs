using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;
using System;
using System.Threading.Tasks;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSignalR();
builder.Services.AddCors(options =>
{
	options.AddDefaultPolicy(policy =>
	{
		policy.WithOrigins("http://localhost:3000")
			  .AllowAnyHeader()
			  .AllowAnyMethod()
			  .AllowCredentials();
	});
});

var app = builder.Build();

app.UseCors();
app.UseRouting();

app.MapHub<SignalingHub>("/signaling");

app.Run("http://localhost:5000");

// SignalingHub.cs
public class SignalingHub : Hub
{
	private static string? senderId;
	private static string? receiverId;

	public async Task Register(string type)
	{
		if (type == "sender")
		{
			senderId = Context.ConnectionId;
			Console.WriteLine($"Sender registrado: {senderId}");

			// Se receiver já está conectado, notifica
			if (receiverId != null)
			{
				await Clients.Client(senderId).SendAsync("receiver-ready");
			}
		}
		else if (type == "receiver")
		{
			receiverId = Context.ConnectionId;
			Console.WriteLine($"Receiver registrado: {receiverId}");

			// Se sender já está conectado, notifica
			if (senderId != null)
			{
				await Clients.Client(senderId).SendAsync("receiver-ready");
			}
		}
	}

	public async Task SendOffer(object offer)
	{
		Console.WriteLine("Offer recebido do sender");
		if (receiverId != null)
		{
			await Clients.Client(receiverId).SendAsync("offer", offer);
		}
	}

	public async Task SendAnswer(object answer)
	{
		Console.WriteLine("Answer recebido do receiver");
		if (senderId != null)
		{
			await Clients.Client(senderId).SendAsync("answer", answer);
		}
	}

	public async Task SendIceCandidate(object candidate, string target)
	{
		var targetId = target == "sender" ? senderId : receiverId;
		if (targetId != null)
		{
			await Clients.Client(targetId).SendAsync("ice-candidate", candidate);
		}
	}

	public override async Task OnDisconnectedAsync(Exception? exception)
	{
		if (Context.ConnectionId == senderId)
		{
			Console.WriteLine("Sender desconectado");
			senderId = null;
		}
		else if (Context.ConnectionId == receiverId)
		{
			Console.WriteLine("Receiver desconectado");
			receiverId = null;
		}

		await base.OnDisconnectedAsync(exception);
	}
}