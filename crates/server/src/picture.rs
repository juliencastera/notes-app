//! Une image du coffre, telle qu'elle peut sortir : sans ce qu'un appareil y a noté en plus de l'image.
//!
//! Une photo de téléphone dit où et quand elle a été prise, parfois par qui. Seuls passent les morceaux qui servent à
//! l'afficher ; l'orientation est réécrite seule.

pub struct Clean {
    pub kind: &'static str,
    pub bytes: Vec<u8>,
    /// Largeur et hauteur, une fois l'image tournée dans le bon sens.
    pub size: Option<(u32, u32)>,
}

/// `None` : ce n'est pas une image connue, ou elle garde des données qu'on ne sait pas retirer.
pub fn clean(bytes: Vec<u8>, extension: &str) -> Option<Clean> {
    let whole = |kind, bytes, size| Some(Clean { kind, bytes, size });
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        png(&bytes)
    } else if bytes.starts_with(b"\xff\xd8") {
        jpeg(&bytes)
    } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        webp(&bytes)
    } else if bytes.starts_with(b"GIF8") {
        let size = (little(&bytes, 6, 2)?, little(&bytes, 8, 2)?);
        whole("image/gif", bytes, Some(size))
    } else if bytes.get(4..8) == Some(b"ftyp") && extension == "avif" {
        let private = [&b"Exif"[..], b"application/rdf+xml"];
        let found = private
            .iter()
            .any(|mark| bytes.windows(mark.len()).any(|part| part == *mark));
        if found { None } else { whole("image/avif", bytes, None) }
    } else if bytes.starts_with(b"BM") && extension == "bmp" {
        whole("image/bmp", bytes, None)
    } else if extension == "svg" {
        whole("image/svg+xml", bytes, None)
    } else {
        None
    }
}

fn big(bytes: &[u8], at: usize, length: usize) -> Option<u32> {
    let part = bytes.get(at..at.checked_add(length)?)?;
    Some(part.iter().fold(0, |sum, byte| sum << 8 | u32::from(*byte)))
}

fn little(bytes: &[u8], at: usize, length: usize) -> Option<u32> {
    let part = bytes.get(at..at.checked_add(length)?)?;
    Some(part.iter().rev().fold(0, |sum, byte| sum << 8 | u32::from(*byte)))
}

fn png(bytes: &[u8]) -> Option<Clean> {
    const SHOWN: [&[u8; 4]; 12] = [
        b"tRNS", b"gAMA", b"cHRM", b"sRGB", b"iCCP", b"cICP", b"sBIT", b"bKGD", b"pHYs", b"acTL", b"fcTL", b"fdAT",
    ];
    let mut kept = bytes[..8].to_vec();
    let mut at = 8;
    while at < bytes.len() {
        let end = at.checked_add(big(bytes, at, 4)? as usize)?.checked_add(12)?;
        let chunk = bytes.get(at..end)?;
        let name = &chunk[4..8];
        // Une majuscule au début : indispensable à l'image.
        if name[0].is_ascii_uppercase() || SHOWN.iter().any(|shown| *shown == name) {
            kept.extend_from_slice(chunk);
        }
        at = end;
        if name == b"IEND" {
            break;
        }
    }
    Some(Clean {
        kind: "image/png",
        size: Some((big(bytes, 16, 4)?, big(bytes, 20, 4)?)),
        bytes: kept,
    })
}

fn jpeg(bytes: &[u8]) -> Option<Clean> {
    let mut kept = vec![0xff, 0xd8];
    let (mut size, mut turned) = (None, None);
    let mut at = 2;
    loop {
        // Entre deux segments, seuls des octets de remplissage sont permis.
        if *bytes.get(at)? != 0xff {
            return None;
        }
        let marker = *bytes.get(at + 1)?;
        if marker == 0xff {
            at += 1;
            continue;
        }
        // Après la fin de l'image, un téléphone range parfois une vidéo ou d'autres photos, avec leurs données.
        if marker == 0xd9 {
            kept.extend([0xff, 0xd9]);
            break;
        }
        let end = at + 2 + big(bytes, at + 2, 2)?.max(2) as usize;
        let segment = bytes.get(at..end)?;
        let content = &segment[4..];
        let shown = match marker {
            0xe0 | 0xee => true,
            0xe2 => content.starts_with(b"ICC_PROFILE\0"),
            0xe1 => {
                if let Some(tiff) = content.strip_prefix(b"Exif\0\0") {
                    turned = turned.or(orientation(tiff));
                }
                false
            }
            0xe3..=0xef | 0xfe => false,
            _ => true,
        };
        if matches!(marker, 0xc0..=0xcf) && !matches!(marker, 0xc4 | 0xc8 | 0xcc) {
            size = Some((big(content, 3, 2)?, big(content, 1, 2)?));
        }
        if shown {
            kept.extend_from_slice(segment);
        }
        at = end;
        // Après l'en-tête d'un passage, l'image elle-même, jusqu'au prochain vrai marqueur.
        if marker == 0xda {
            let data = bytes.get(at..)?;
            let next = data
                .windows(2)
                .position(|pair| pair[0] == 0xff && !matches!(pair[1], 0 | 0xd0..=0xd7 | 0xff));
            // Une image coupée en route s'affiche quand même, jusqu'où elle va.
            let length = next.unwrap_or(data.len());
            kept.extend_from_slice(&data[..length]);
            at += length;
            if next.is_none() {
                kept.extend([0xff, 0xd9]);
                break;
            }
        }
    }
    if let Some(turned) = turned.filter(|turned| *turned != 1) {
        let mut segment = vec![0xff, 0xe1, 0, 34];
        segment.extend(b"Exif\0\0");
        segment.extend(only_orientation(turned));
        kept.splice(2..2, segment);
    }
    Some(Clean {
        kind: "image/jpeg",
        bytes: kept,
        size: turn(size, turned),
    })
}

fn webp(bytes: &[u8]) -> Option<Clean> {
    const SHOWN: [&[u8; 4]; 7] = [b"VP8X", b"VP8 ", b"VP8L", b"ALPH", b"ANIM", b"ANMF", b"ICCP"];
    const EXIF: u8 = 0x08;
    const XMP: u8 = 0x04;
    let mut kept = bytes[..12].to_vec();
    let (mut size, mut turned, mut flags) = (None, None, None);
    let mut at = 12;
    while at + 8 <= bytes.len() {
        let length = little(bytes, at + 4, 4)? as usize;
        let content = bytes.get(at + 8..(at + 8).checked_add(length)?)?;
        let name = &bytes[at..at + 4];
        match name {
            b"VP8X" => {
                flags = Some(kept.len() + 8);
                size = Some((little(content, 4, 3)? + 1, little(content, 7, 3)? + 1));
            }
            b"VP8 " if size.is_none() => {
                size = Some((little(content, 6, 2)? & 0x3fff, little(content, 8, 2)? & 0x3fff));
            }
            b"VP8L" if size.is_none() => {
                let both = little(content, 1, 4)?;
                size = Some(((both & 0x3fff) + 1, (both >> 14 & 0x3fff) + 1));
            }
            b"EXIF" => turned = orientation(content.strip_prefix(b"Exif\0\0").unwrap_or(content)),
            _ => {}
        }
        // Chaque morceau tient sur un nombre pair d'octets.
        let end = at + 8 + length + length % 2;
        if SHOWN.iter().any(|shown| *shown == name) {
            kept.extend_from_slice(&bytes[at..end.min(bytes.len())]);
        }
        at = end;
    }
    if let Some(flags) = flags {
        kept[flags] &= !(EXIF | XMP);
        if let Some(turned) = turned.filter(|turned| *turned != 1) {
            kept[flags] |= EXIF;
            kept.extend(b"EXIF\x1a\0\0\0");
            kept.extend(only_orientation(turned));
        }
    }
    let length = u32::try_from(kept.len() - 8).ok()?;
    kept[4..8].copy_from_slice(&length.to_le_bytes());
    Some(Clean {
        kind: "image/webp",
        bytes: kept,
        size: turn(size, turned),
    })
}

/// Le sens de la photo, de 1 (droite) à 8, lu dans ses données Exif.
fn orientation(tiff: &[u8]) -> Option<u8> {
    let read = match tiff.get(..4)? {
        b"II*\0" => little,
        b"MM\0*" => big,
        _ => return None,
    };
    let start = read(tiff, 4, 4)? as usize;
    (0..read(tiff, start, 2)? as usize)
        .map_while(|index| start.checked_add(2 + 12 * index))
        .find(|at| read(tiff, *at, 2) == Some(0x0112))
        .and_then(|at| read(tiff, at + 8, 2))
        .and_then(|value| u8::try_from(value).ok())
        .filter(|value| (1..=8).contains(value))
}

/// Des données Exif de 26 octets, qui ne disent que le sens de la photo.
fn only_orientation(turned: u8) -> [u8; 26] {
    let mut tiff = *b"II*\0\x08\0\0\0\x01\0\x12\x01\x03\0\x01\0\0\0\0\0\0\0\0\0\0\0";
    tiff[18] = turned;
    tiff
}

fn turn(size: Option<(u32, u32)>, turned: Option<u8>) -> Option<(u32, u32)> {
    size.map(|(width, height)| {
        if turned.is_some_and(|turned| turned > 4) {
            (height, width)
        } else {
            (width, height)
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn has(bytes: &[u8], text: &[u8]) -> bool {
        bytes.windows(text.len()).any(|part| part == text)
    }

    /// Le sens 6, puis un lieu.
    fn exif() -> Vec<u8> {
        let mut tiff = b"MM\0*\0\0\0\x08\0\x02".to_vec();
        tiff.extend(b"\x01\x12\0\x03\0\0\0\x01\0\x06\0\0");
        tiff.extend(b"\x88\x25\0\x04\0\0\0\x01\0\0\0\x26\0\0\0\0GPS 48.8584");
        tiff
    }

    fn photo() -> Vec<u8> {
        let segment = |marker: u8, content: &[u8]| {
            let mut segment = vec![0xff, marker];
            segment.extend((content.len() as u16 + 2).to_be_bytes());
            segment.extend(content);
            segment
        };
        let mut photo = vec![0xff, 0xd8];
        photo.extend(segment(0xe0, b"JFIF\0"));
        photo.extend(segment(0xe1, &[b"Exif\0\0", exif().as_slice()].concat()));
        photo.extend(segment(0xe1, b"http://ns.adobe.com/xap/1.0/\0XMP secret"));
        photo.extend(segment(0xe2, b"ICC_PROFILE\0couleurs"));
        photo.extend(segment(0xe2, b"MPF\0secret"));
        photo.extend(segment(0xed, b"Photoshop 3.0\0IPTC secret"));
        photo.extend(segment(0xfe, b"commentaire secret"));
        photo.extend(segment(0xc2, b"\x08\0\x03\0\x04\x01\x01\x11\0"));
        photo.extend(segment(0xda, b"\x01"));
        photo.extend(b"pixels\xff\0\xff\xd0encore");
        photo.extend(segment(0xc4, b"table"));
        photo.extend(segment(0xda, b"\x01"));
        photo.extend(b"fin\xff\xd9");
        photo.extend(b"\xff\xd8video secret");
        photo
    }

    #[test]
    fn une_photo_perd_son_lieu_et_garde_son_sens() {
        let photo = clean(photo(), "jpg").unwrap();
        assert_eq!((photo.kind, photo.size), ("image/jpeg", Some((3, 4))));
        for kept in [
            &b"JFIF"[..],
            b"couleurs",
            b"pixels\xff\0\xff\xd0encore",
            b"table",
            b"fin\xff\xd9",
        ] {
            assert!(has(&photo.bytes, kept), "{}", String::from_utf8_lossy(kept));
        }
        for gone in [&b"GPS"[..], b"secret", b"XMP", b"Photoshop"] {
            assert!(!has(&photo.bytes, gone), "{}", String::from_utf8_lossy(gone));
        }
        // Ce qui reste se relit, et dit toujours le même sens.
        assert_eq!(&photo.bytes[..12], b"\xff\xd8\xff\xe1\0\x22Exif\0\0");
        assert_eq!(orientation(&photo.bytes[12..]), Some(6));
        let again = clean(photo.bytes.clone(), "jpg").unwrap();
        assert_eq!(again.bytes, photo.bytes);
    }

    #[test]
    fn png_et_webp() {
        let chunk = |name: &[u8], content: &[u8]| {
            let mut chunk = (content.len() as u32).to_be_bytes().to_vec();
            chunk.extend(name);
            chunk.extend(content);
            chunk.extend(b"crc.");
            chunk
        };
        let mut png = b"\x89PNG\r\n\x1a\n".to_vec();
        png.extend(chunk(b"IHDR", b"\0\0\0\x28\0\0\0\x1e\x08\x06\0\0\0"));
        png.extend(chunk(b"gAMA", b"gamma"));
        png.extend(chunk(b"tEXt", b"secret"));
        png.extend(chunk(b"eXIf", &exif()));
        png.extend(chunk(b"IDAT", b"pixels"));
        png.extend(chunk(b"IEND", b""));
        png.extend(b"secret");
        let png = clean(png, "png").unwrap();
        assert_eq!(png.size, Some((40, 30)));
        assert!(has(&png.bytes, b"gamma") && has(&png.bytes, b"pixels") && png.bytes.ends_with(b"IENDcrc."));
        assert!(!has(&png.bytes, b"secret") && !has(&png.bytes, b"GPS"));

        let chunk = |name: &[u8], content: &[u8]| {
            let mut chunk = name.to_vec();
            chunk.extend((content.len() as u32).to_le_bytes());
            chunk.extend(content);
            chunk.resize(chunk.len() + content.len() % 2, 0);
            chunk
        };
        let mut webp = b"RIFF\0\0\0\0WEBP".to_vec();
        webp.extend(chunk(b"VP8X", b"\x1c\0\0\0\x27\0\0\x1d\0\0"));
        webp.extend(chunk(b"VP8 ", b"pixel"));
        webp.extend(chunk(b"EXIF", &exif()));
        webp.extend(chunk(b"XMP ", b"secret"));
        let webp = clean(webp, "webp").unwrap();
        assert_eq!(webp.size, Some((30, 40)));
        assert_eq!(webp.bytes[20], 0x18);
        assert_eq!(little(&webp.bytes, 4, 4).unwrap() as usize, webp.bytes.len() - 8);
        assert!(has(&webp.bytes, b"pixel") && !has(&webp.bytes, b"secret") && !has(&webp.bytes, b"GPS"));
        assert_eq!(orientation(&webp.bytes[webp.bytes.len() - 26..]), Some(6));
    }

    #[test]
    fn un_fichier_abime_ou_inconnu_ne_sort_pas() {
        let photo = photo();
        for length in 0..photo.len() {
            // Coupée n'importe où : jamais de panique, et jamais ce qu'elle cachait.
            if let Some(cut) = clean(photo[..length].to_vec(), "jpg") {
                assert!(!has(&cut.bytes, b"GPS") && !has(&cut.bytes, b"secret"), "{length}");
            }
        }
        assert!(clean(b"<script>alert(1)</script>".to_vec(), "png").is_none());
        assert!(clean(b"\0\0\0\x20ftypheic Exif GPS".to_vec(), "jpg").is_none());
        assert!(clean(b"\0\0\0\x20ftypavif Exif GPS".to_vec(), "avif").is_none());
        assert!(clean(b"\0\0\0\x20ftypavif".to_vec(), "avif").is_some());
        assert!(clean(b"\x89PNG\r\n\x1a\n\xff\xff\xff\xffIHDR".to_vec(), "png").is_none());
        assert!(clean(b"RIFF\0\0\0\0WEBPVP8 \xff\xff\xff\xff".to_vec(), "webp").is_none());
    }
}
