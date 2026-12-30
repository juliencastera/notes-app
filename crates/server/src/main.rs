use std::process::ExitCode;
use std::time::Duration;

use anyhow::{Context, Result, bail, ensure};
use notes_server::Server;
use notes_server::config::Config;
use tokio::net::TcpListener;

#[tokio::main]
async fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match run(&args.iter().map(String::as_str).collect::<Vec<_>>()).await {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("erreur : {error:#}");
            ExitCode::FAILURE
        }
    }
}

async fn run(command: &[&str]) -> Result<()> {
    match command {
        [] => {
            let config = Config::from_env()?;
            let listener = TcpListener::bind(config.listen)
                .await
                .with_context(|| format!("écoute sur {}", config.listen))?;
            println!(
                "notes-server {} écoute sur {}",
                env!("CARGO_PKG_VERSION"),
                config.listen
            );
            let server = Server::new(config)?;
            tokio::select! {
                result = server.run(listener) => result,
                () = stopped() => Ok(()),
            }
        }
        // Lancée par Docker : la réponse du serveur, sans outil de plus dans l'image.
        ["healthcheck"] => {
            let port = Config::from_env()?.listen.port();
            let client = reqwest::Client::builder()
                .no_proxy()
                .timeout(Duration::from_secs(4))
                .build()?;
            let reply = client.get(format!("http://127.0.0.1:{port}/health")).send().await?;
            ensure!(reply.status().is_success(), "le serveur répond {}", reply.status());
            Ok(())
        }
        ["check"] | ["check", "--message"] => {
            ensure!(
                Server::new(Config::from_env()?)?.check(command.len() > 1).await,
                "au moins un réglage est à revoir"
            );
            Ok(())
        }
        _ => bail!(
            "commande inconnue : {} (aucune, check, check --message ou healthcheck)",
            command.join(" ")
        ),
    }
}

/// Docker envoie SIGTERM. Rien à terminer : un rappel interrompu n'est pas encore noté, il repartira.
async fn stopped() {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{SignalKind, signal};
        if let Ok(mut term) = signal(SignalKind::terminate()) {
            tokio::select! { _ = term.recv() => {}, _ = tokio::signal::ctrl_c() => {} }
            return;
        }
    }
    let _ = tokio::signal::ctrl_c().await;
}
