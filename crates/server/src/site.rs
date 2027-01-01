//! La page de présentation, à la racine du même domaine : des fichiers construits par `site/`, servis tels quels. Sans
//! `NOTES_SITE`, elle n'existe pas.

use std::io::ErrorKind;
use std::path::Path;

use axum::extract::Request;
use axum::http::{HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use tower_http::services::ServeDir;

/// Tout vient d'ici : ni script, ni image, ni police d'ailleurs.
const POLICY: &str = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; \
                      connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

pub struct Site(ServeDir);

impl Site {
    pub fn new(dir: &Path) -> Self {
        // Les copies compressées sont prêtes à côté de chaque fichier.
        Site(ServeDir::new(dir).precompressed_br().precompressed_gzip())
    }

    pub async fn serve(&self, request: Request) -> Response {
        // Leur nom change avec leur contenu.
        let named = ["/assets/", "/img/"]
            .iter()
            .any(|start| request.uri().path().starts_with(start));
        let mut response = match self.0.clone().try_call(request).await {
            Ok(response) => response.into_response(),
            Err(error) if matches!(error.kind(), ErrorKind::NotFound | ErrorKind::NotADirectory) => {
                StatusCode::NOT_FOUND.into_response()
            }
            Err(error) => {
                eprintln!("site : {error}");
                StatusCode::INTERNAL_SERVER_ERROR.into_response()
            }
        };
        let kept = named && response.status() != StatusCode::NOT_FOUND;
        let cache = if kept {
            "public, max-age=31536000, immutable"
        } else {
            // `no-transform` : Cloudflare ajouterait sinon ses scripts à la page.
            "public, max-age=300, no-transform"
        };
        for (name, value) in [
            (header::CACHE_CONTROL, cache),
            (header::CONTENT_SECURITY_POLICY, POLICY),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
            (header::REFERRER_POLICY, "strict-origin-when-cross-origin"),
        ] {
            response.headers_mut().insert(name, HeaderValue::from_static(value));
        }
        response
    }
}
