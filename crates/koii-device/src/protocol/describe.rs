//! One-line, human-readable descriptions of file-protocol payloads for debug logs.

const TEXT_LIMIT: usize = 200;
const HEX_LIMIT: usize = 24;

fn word(bytes: &[u8]) -> u16 {
    u16::from_be_bytes([bytes[0], bytes[1]])
}

fn hex(bytes: &[u8]) -> String {
    let shown: Vec<_> = bytes
        .iter()
        .take(HEX_LIMIT)
        .map(|byte| format!("{byte:02x}"))
        .collect();
    let more = if bytes.len() > HEX_LIMIT { " …" } else { "" };
    format!("{}{more}", shown.join(" "))
}

fn text(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes)
        .trim_end_matches('\0')
        .to_owned()
}

/// Describe a request payload as sent to the EP-133, before SysEx framing.
pub fn describe_request(payload: &[u8]) -> String {
    match payload {
        [] => "empty request".to_owned(),
        [0x01, 0x01, ..] => "init".to_owned(),
        [0x02, 0x00, 0x05, s1, s0, p1, p0, size @ ..] if size.len() >= 4 => {
            let bytes = u32::from_be_bytes([size[0], size[1], size[2], size[3]]);
            format!(
                "create file {} in node {}, {bytes} bytes, \"{}\"",
                word(&[*s1, *s0]),
                word(&[*p1, *p0]),
                text(&size[4..])
            )
        }
        [0x02, 0x01, p1, p0] => format!("end write at page {}", word(&[*p1, *p0])),
        [0x02, 0x01, p1, p0, data @ ..] => {
            format!("write page {}, {} bytes", word(&[*p1, *p0]), data.len())
        }
        [0x03, 0x00, n1, n0, o3, o2, o1, o0] => format!(
            "open read node {} at offset {}",
            word(&[*n1, *n0]),
            u32::from_be_bytes([*o3, *o2, *o1, *o0])
        ),
        [0x03, 0x01, p1, p0] => format!("read page {}", word(&[*p1, *p0])),
        [0x04, p1, p0, n1, n0] => {
            format!("list node {} page {}", word(&[*n1, *n0]), word(&[*p1, *p0]))
        }
        [0x05, 0x01, n1, n0] => format!("play node {}", word(&[*n1, *n0])),
        [0x06, n1, n0] => format!("delete node {}", word(&[*n1, *n0])),
        [0x07, 0x01, n1, n0, json @ ..] => {
            format!("set metadata node {} {}", word(&[*n1, *n0]), text(json))
        }
        [0x07, 0x02, n1, n0, p1, p0] => format!(
            "get metadata node {} page {}",
            word(&[*n1, *n0]),
            word(&[*p1, *p0])
        ),
        [0x0b, n1, n0] => format!("stat node {}", word(&[*n1, *n0])),
        _ => format!("unknown request {}", hex(payload)),
    }
}

/// Describe a reply payload: its size, then its readable text (metadata JSON, names) if it has
/// any, otherwise its leading bytes.
pub fn describe_reply(reply: &[u8]) -> String {
    if reply.is_empty() {
        return "0 bytes".to_owned();
    }
    let runs: Vec<_> = reply
        .split(|byte| !(0x20..=0x7e).contains(byte))
        .filter(|run| run.len() >= 4)
        .map(|run| String::from_utf8_lossy(run).into_owned())
        .collect();
    let detail = if runs.is_empty() {
        hex(reply)
    } else {
        let joined = runs.join(" ");
        match joined.char_indices().nth(TEXT_LIMIT) {
            Some((cut, _)) => format!("{} …", &joined[..cut]),
            None => joined,
        }
    };
    format!("{} bytes: {detail}", reply.len())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_each_request_with_its_node_and_arguments() {
        let cases: [(&[u8], &str); 12] = [
            (&[0x01, 0x01, 0x00, 0x40, 0x00, 0x00], "init"),
            (
                b"\x02\x00\x05\x02\x58\x03\xe8\x00\x00\x24\x9f600.pcm\x00",
                "create file 600 in node 1000, 9375 bytes, \"600.pcm\"",
            ),
            (
                &[0x02, 0x01, 0x00, 0x03, 0xaa, 0xbb],
                "write page 3, 2 bytes",
            ),
            (&[0x02, 0x01, 0x00, 0x04], "end write at page 4"),
            (
                &[0x03, 0x00, 0x00, 0x01, 0x00, 0x00, 0x01, 0x00],
                "open read node 1 at offset 256",
            ),
            (&[0x03, 0x01, 0x00, 0x0c], "read page 12"),
            (&[0x04, 0x00, 0x01, 0x07, 0xd0], "list node 2000 page 1"),
            (&[0x05, 0x01, 0x00, 0x2a], "play node 42"),
            (&[0x06, 0x00, 0x2a], "delete node 42"),
            (
                b"\x07\x01\x07\xd0{\"active\":5000}\x00",
                "set metadata node 2000 {\"active\":5000}",
            ),
            (
                &[0x07, 0x02, 0x0c, 0x81, 0x00, 0x00],
                "get metadata node 3201 page 0",
            ),
            (&[0x0b, 0x03, 0xe8], "stat node 1000"),
        ];
        for (payload, expected) in cases {
            assert_eq!(describe_request(payload), expected);
        }
        assert_eq!(describe_request(&[0x09, 0x01]), "unknown request 09 01");
        assert_eq!(describe_request(&[]), "empty request");
    }

    #[test]
    fn shows_reply_size_with_readable_text_or_leading_bytes() {
        assert_eq!(describe_reply(&[]), "0 bytes");
        assert_eq!(
            describe_reply(b"\x00\x00{\"active\":3000}\x00"),
            "18 bytes: {\"active\":3000}"
        );
        assert_eq!(
            describe_reply(&[0x00, 0x40, 0x01, 0xb1]),
            "4 bytes: 00 40 01 b1"
        );
        let long = [0xffu8; 40];
        assert_eq!(
            describe_reply(&long),
            format!("40 bytes: {} …", ["ff"; 24].join(" "))
        );
    }
}
