//! vimrc の書き方の設定を読む（Vim モード。F-021。詳細設計 9.4。Q-036）。
//!
//! 行ごとに読み、「読まずに通す（空・コメント）」「読んだ（map・unmap・mapclear・let・set）」
//! 「飛ばした（読めない）」のどれかに分ける。どんな入力でも落ちない。
//! 結果は画面が `@replit/codemirror-vim` の API（`Vim.map` など）に流す。

use serde::{Deserialize, Serialize};

/// 読むファイルの大きさの上限（バイト）。超えたら読まない（接続層が知らせる）。
pub const MAX_BYTES: usize = 256 * 1024;
/// 飛ばした行の一覧に出す、行の文字の長さの上限（文字数）。
pub const SKIPPED_TEXT_MAX: usize = 80;
/// `<Leader>` の既定（Vim と同じ）。
pub const DEFAULT_LEADER: &str = "\\";

/// 割り当てを効かせるモード（`@replit/codemirror-vim` の context と同じ名前）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum VimContext {
    Normal,
    Visual,
    Insert,
    OperatorPending,
}

/// 割り当ての種類。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum MapKind {
    Map,
    Unmap,
    Mapclear,
}

/// 1 つの割り当て（map・unmap・mapclear の 1 行）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Mapping {
    /// 行番号（1 から。続きの行は始まりの行）
    pub line: usize,
    pub kind: MapKind,
    /// 効かせるモード。`None` は `map` と同じ（ノーマル・ビジュアル・オペレーター待ち）
    pub context: Option<VimContext>,
    /// 左辺（`<Leader>` は置き換えたあと）。mapclear は空
    pub lhs: String,
    /// 右辺（`<Leader>` は置き換えたあと）。unmap・mapclear は空
    pub rhs: String,
    /// `noremap` 系か
    pub noremap: bool,
}

/// `set` の値。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(untagged)]
pub enum OptionValue {
    Bool(bool),
    Number(u32),
    Text(String),
}

/// 読んだ `set` の項目。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VimOption {
    pub line: usize,
    /// 正式な名前（`ic` なら `ignorecase`）
    pub name: String,
    pub value: OptionValue,
}

/// 飛ばした行。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Skipped {
    pub line: usize,
    /// その行（先頭と末尾の空白を除き、長ければ省く）
    pub text: String,
    /// 飛ばした理由（利用者に見せる文）
    pub reason: String,
}

/// vimrc を読んだ結果。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VimrcResult {
    /// 最後の `<Leader>`（読み終えたときの mapleader）
    pub leader: String,
    pub mappings: Vec<Mapping>,
    pub options: Vec<VimOption>,
    pub skipped: Vec<Skipped>,
}

impl VimrcResult {
    /// 何もない結果（ファイルが無いときなど）。
    pub fn empty() -> VimrcResult {
        VimrcResult {
            leader: DEFAULT_LEADER.to_string(),
            mappings: Vec::new(),
            options: Vec::new(),
            skipped: Vec::new(),
        }
    }
}

/// 飛ばす理由（利用者に見せる文）。
pub mod reason {
    pub const UNSUPPORTED: &str = "pin-memo では使えないコマンドです";
    pub const NO_MODE: &str = "pin-memo にはそのモードがありません";
    pub const EXPR: &str = "<expr>・<script> の割り当ては読めません";
    pub const NO_RHS: &str = "右辺（割り当てる先）がありません";
    pub const NO_LHS: &str = "左辺（割り当てるキー）がありません";
    pub const BAR: &str = "| で続けた複数のコマンドは読めません（<Bar> と書くと読めます）";
    pub const EX_LHS: &str = ": で始まる左辺（ex コマンドの割り当て）は読めません";
    pub const LET: &str = "mapleader・maplocalleader のほかの let は読めません";
    pub const LET_VALUE: &str = "let の値は '…' か \"…\" で書いてください";
    pub const SET_EMPTY: &str = "set の項目がありません";
    pub const SET_BAD_VALUE: &str = "set の値が読めません";
    pub const UNKNOWN_KEY: &str = "pin-memo の Vim では読めないキーの名前があります";
    pub const UNMAP_OTHER_MODE: &str =
        "このキーは別のモードで割り当てています（割り当てたときと同じモードの unmap 系で外してください）";
    pub const UNMAP_DEFAULT: &str =
        "外せるのは、この vimrc で前の行に同じモードで割り当てたキーだけです（Vim の既定のキーは外せません）";
    pub const CASE_ALWAYS: &str =
        "検索はいつも ignorecase・smartcase の動きで、noignorecase・nosmartcase は効きません";
}

/// 割り当てのコマンド。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum MapCmd {
    /// 効かせるモード（`Err` はそのモードがないので飛ばす）
    Map {
        context: Result<Option<VimContext>, ()>,
        noremap: bool,
    },
    Unmap {
        context: Result<Option<VimContext>, ()>,
    },
    Mapclear {
        context: Result<Option<VimContext>, ()>,
    },
}

/// 名前（正式な名前）と、略せる最も短い長さ。Vim の `:help map-commands` の略し方に合わせる。
const MAP_COMMANDS: &[(&str, usize)] = &[
    ("map", 3),
    ("noremap", 2),
    ("nmap", 2),
    ("nnoremap", 2),
    ("vmap", 2),
    ("vnoremap", 2),
    ("xmap", 2),
    ("xnoremap", 2),
    ("smap", 4),
    ("snoremap", 4),
    ("omap", 2),
    ("onoremap", 3),
    ("imap", 2),
    ("inoremap", 3),
    ("lmap", 2),
    ("lnoremap", 2),
    ("cmap", 2),
    ("cnoremap", 3),
    ("tmap", 3),
    ("tnoremap", 3),
    ("unmap", 3),
    ("nunmap", 3),
    ("vunmap", 2),
    ("xunmap", 2),
    ("sunmap", 4),
    ("ounmap", 2),
    ("iunmap", 2),
    ("lunmap", 3),
    ("cunmap", 2),
    ("tunmap", 3),
    ("mapclear", 4),
    ("nmapclear", 5),
    ("vmapclear", 5),
    ("xmapclear", 5),
    ("smapclear", 5),
    ("omapclear", 5),
    ("imapclear", 5),
    ("lmapclear", 5),
    ("cmapclear", 5),
    ("tmapclear", 5),
];

/// 書かれた名前を正式な名前にする（略した名前も受け付ける）。
fn full_name<'a>(word: &str, table: &[(&'a str, usize)]) -> Option<&'a str> {
    table
        .iter()
        .find(|(full, min)| word.len() >= *min && full.starts_with(word))
        .map(|(full, _)| *full)
}

/// モードの文字（`n`・`v` など。無ければ空）から効かせるモードを決める。`!` 付きは挿入。
fn context_of(prefix: &str, bang: bool) -> Option<Result<Option<VimContext>, ()>> {
    Some(match (prefix, bang) {
        ("", false) => Ok(None),
        // map! は挿入とコマンド行。コマンド行はないので挿入だけにする
        ("", true) => Ok(Some(VimContext::Insert)),
        ("n", false) => Ok(Some(VimContext::Normal)),
        // select モードはないので、x と v を同じにする
        ("v" | "x", false) => Ok(Some(VimContext::Visual)),
        ("o", false) => Ok(Some(VimContext::OperatorPending)),
        ("i", false) => Ok(Some(VimContext::Insert)),
        ("s" | "l" | "c" | "t", false) => Err(()),
        _ => return None,
    })
}

/// 割り当てのコマンドか。`word` はコマンドの名前（`!` は含まない）。
fn map_cmd(word: &str, bang: bool) -> Option<MapCmd> {
    let full = full_name(word, MAP_COMMANDS)?;
    if let Some(rest) = full.strip_suffix("mapclear") {
        return Some(MapCmd::Mapclear {
            context: context_of(rest, bang)?,
        });
    }
    if let Some(rest) = full.strip_suffix("unmap") {
        return Some(MapCmd::Unmap {
            context: context_of(rest, bang)?,
        });
    }
    if let Some(rest) = full.strip_suffix("noremap") {
        return Some(MapCmd::Map {
            context: context_of(rest, bang)?,
            noremap: true,
        });
    }
    let rest = full.strip_suffix("map")?;
    Some(MapCmd::Map {
        context: context_of(rest, bang)?,
        noremap: false,
    })
}

/// 論理行（続きの行をつないだもの）と、その始まりの行番号。
fn logical_lines(text: &str) -> Vec<(usize, String)> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let mut out: Vec<(usize, String)> = Vec::new();
    for (i, raw) in text.lines().enumerate() {
        let trimmed = raw.trim_start();
        // 行の続き（Vim の line-continuation）。前の行があればつなぐ
        if let Some(rest) = trimmed.strip_prefix('\\') {
            if let Some(last) = out.last_mut() {
                last.1.push_str(rest);
                continue;
            }
        }
        out.push((i + 1, raw.to_string()));
    }
    out
}

fn shorten(s: &str) -> String {
    let t = s.trim();
    if t.chars().count() <= SKIPPED_TEXT_MAX {
        return t.to_string();
    }
    let mut out: String = t.chars().take(SKIPPED_TEXT_MAX - 1).collect();
    out.push('…');
    out
}

/// 大文字・小文字を区別せずに `<Leader>` などを置き換える。
fn replace_ci(s: &str, pat: &str, to: &str) -> String {
    let lower = s.to_ascii_lowercase();
    let pat = pat.to_ascii_lowercase();
    let mut out = String::with_capacity(s.len());
    let mut i = 0;
    while let Some(pos) = lower[i..].find(&pat) {
        out.push_str(&s[i..i + pos]);
        out.push_str(to);
        i += pos + pat.len();
    }
    out.push_str(&s[i..]);
    out
}

/// `<…>` の中の特別なキーの名前を、`@replit/codemirror-vim` が付ける名前にする（`None` は知らない名前）。
fn special_name(name: &str) -> Option<&'static str> {
    Some(match name.to_ascii_lowercase().as_str() {
        "cr" | "enter" | "return" => "CR",
        "esc" => "Esc",
        "space" => "Space",
        "bs" => "BS",
        "del" => "Del",
        "tab" => "Tab",
        "up" => "Up",
        "down" => "Down",
        "left" => "Left",
        "right" => "Right",
        "home" => "Home",
        "end" => "End",
        "pageup" => "PageUp",
        "pagedown" => "PageDown",
        "ins" | "insert" => "Ins",
        "bslash" => "\\",
        _ => return None,
    })
}

/// `<…>` の 1 つを、`@replit/codemirror-vim` がキーの押し下げから作る名前にそろえる
/// （`vimKeyFromEvent` と同じ: 修飾キーは C-・A-・M-・S- の順、文字は S- が無ければ小文字）。
/// Vim は `<C-J>` と `<c-j>` を同じに読むが、codemirror-vim は文字列をそのまま比べるため。
/// 読めない `<…>`（`<register>`・`<Plug>` など）は `None`（そのまま残す）。
fn normalize_key(inner: &str) -> Option<String> {
    let parts: Vec<&str> = inner.split('-').collect();
    // `<C-->` のように主キーが - のとき、最後の 2 つが空になる
    let (mods, main) = match parts.as_slice() {
        [rest @ .., "", ""] if !rest.is_empty() => (rest, "-"),
        [rest @ .., last] => (rest, *last),
        [] => return None,
    };
    let (mut c, mut a, mut m, mut sh) = (false, false, false, false);
    for p in mods {
        match p.to_ascii_uppercase().as_str() {
            "C" => c = true,
            "A" => a = true,
            "M" | "D" => m = true,
            "S" => sh = true,
            _ => return None,
        }
    }
    let mut chars = main.chars();
    let key = match (chars.next(), chars.next()) {
        (Some(ch), None) if ch.is_ascii_alphabetic() => {
            // Vim では <C-A> と <C-a> は同じ。Shift は S- で書く
            if sh {
                ch.to_ascii_uppercase().to_string()
            } else if c || a || m {
                ch.to_ascii_lowercase().to_string()
            } else {
                ch.to_string()
            }
        }
        (Some(ch), None) if !ch.is_whitespace() && ch != '>' => ch.to_string(),
        _ => {
            if let Some(n) = main
                .strip_prefix(['f', 'F'])
                .and_then(|n| n.parse::<u8>().ok())
                .filter(|n| (1..=24).contains(n))
            {
                format!("F{n}")
            } else if main.eq_ignore_ascii_case("lt") && mods.is_empty() {
                return Some("<".into());
            } else {
                special_name(main)?.to_string()
            }
        }
    };
    let mut name = String::new();
    if c {
        name.push_str("C-");
    }
    if a {
        name.push_str("A-");
    }
    if m {
        name.push_str("M-");
    }
    if sh && (!name.is_empty() || key.chars().count() > 1) {
        name.push_str("S-");
    }
    name.push_str(&key);
    Some(if name.chars().count() > 1 {
        format!("<{name}>")
    } else {
        name
    })
}

/// 割り当ての左辺・右辺の `<…>` を、`@replit/codemirror-vim` の名前にそろえる。
pub fn normalize_keys(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(start) = rest.find('<') {
        out.push_str(&rest[..start]);
        let after = &rest[start + 1..];
        // `<C->>`（Ctrl+>）のような書き方は読まず、そのまま残す
        match after.find('>') {
            Some(end) if end > 0 && !after[..end].contains('<') && !after[..end].contains(' ') => {
                match normalize_key(&after[..end]) {
                    Some(n) => out.push_str(&n),
                    None => out.push_str(&rest[start..start + end + 2]),
                }
                rest = &after[end + 1..];
            }
            _ => {
                out.push('<');
                rest = after;
            }
        }
    }
    out.push_str(rest);
    out
}

/// そろえられなかったキーの名前（`<Help>`・`<kPlus>`・`<Plug>` など）を探す。押しても
/// codemirror-vim はその名前を作らないので、その割り当ては効かない（飛ばして知らせる）。
fn unknown_key_name(s: &str) -> Option<String> {
    let mut rest = s;
    while let Some(start) = rest.find('<') {
        let after = &rest[start + 1..];
        let end = after.find('>')?;
        let inner = &after[..end];
        let looks_like_key = inner
            .chars()
            .next()
            .is_some_and(|c| c.is_ascii_alphabetic())
            && inner.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
            && inner.chars().count() > 1;
        if looks_like_key && normalize_key(inner).is_none() {
            return Some(format!("<{inner}>"));
        }
        rest = after;
    }
    None
}

/// mapleader の値を割り当ての書き方にする（空白は `<Space>`）。
fn leader_keys(leader: &str) -> String {
    leader
        .chars()
        .map(|c| match c {
            ' ' => "<Space>".to_string(),
            c => c.to_string(),
        })
        .collect()
}

/// 先頭の空白で区切られた語を 1 つ取り出す。残りは先頭の空白を除く。
fn split_word(s: &str) -> (&str, &str) {
    let s = s.trim_start();
    match s.find(char::is_whitespace) {
        Some(i) => (&s[..i], s[i..].trim_start()),
        None => (s, ""),
    }
}

/// 割り当ての特別な引数。読んで捨てるもの。
const MAP_ARGS_IGNORED: [&str; 5] = ["<silent>", "<nowait>", "<unique>", "<buffer>", "<special>"];
/// この行を飛ばす引数。
const MAP_ARGS_REJECTED: [&str; 2] = ["<expr>", "<script>"];

/// 先頭の特別な引数（`<silent>` など。大文字・小文字を問わない）を取り除く。Vim と同じく、
/// 間に空白が無くてもよい（`<silent><expr>`）。飛ばす引数があれば `Err`。
fn strip_map_args(rest: &str) -> Result<&str, ()> {
    let mut rest = rest.trim_start();
    'outer: loop {
        for arg in MAP_ARGS_IGNORED.iter().chain(MAP_ARGS_REJECTED.iter()) {
            let matched = rest
                .get(..arg.len())
                .is_some_and(|head| head.eq_ignore_ascii_case(arg));
            if matched {
                if MAP_ARGS_REJECTED.contains(arg) {
                    return Err(());
                }
                rest = rest[arg.len()..].trim_start();
                continue 'outer;
            }
        }
        return Ok(rest);
    }
}

/// 右辺に、そのままの `|`（コマンドの区切り）があるか。`\|`・`<Bar>` は区切りではない。
fn has_bare_bar(rhs: &str) -> bool {
    let mut prev = '\0';
    for c in rhs.chars() {
        if c == '|' && prev != '\\' {
            return true;
        }
        prev = c;
    }
    false
}

/// `\|` と `<Bar>` を、Vim の API に渡す `|` にする。
fn unescape_bar(s: &str) -> String {
    replace_ci(&s.replace("\\|", "|"), "<bar>", "|")
}

/// let の値（'…' か "…"）を読む。
fn let_string(raw: &str) -> Option<String> {
    let raw = raw.trim();
    if let Some(inner) = raw.strip_prefix('\'').and_then(|r| r.strip_suffix('\'')) {
        if inner.is_empty() || !inner.contains('\'') || inner.contains("''") {
            return Some(inner.replace("''", "'"));
        }
        return None;
    }
    let inner = raw.strip_prefix('"')?.strip_suffix('"')?;
    let mut out = String::new();
    let mut chars = inner.chars().peekable();
    while let Some(c) = chars.next() {
        if c != '\\' {
            if c == '"' {
                return None;
            }
            out.push(c);
            continue;
        }
        match chars.next() {
            Some('<') => {
                // "\<Space>" などの特別なキー
                let mut name = String::new();
                for d in chars.by_ref() {
                    if d == '>' {
                        break;
                    }
                    name.push(d);
                }
                match name.to_ascii_lowercase().as_str() {
                    "space" => out.push(' '),
                    "tab" => out.push('\t'),
                    _ => return None,
                }
            }
            Some('t') => out.push('\t'),
            Some(d) => out.push(d),
            None => out.push('\\'),
        }
    }
    Some(out)
}

/// 読む `set` の項目の正式な名前と種類。
#[derive(Clone, Copy, PartialEq, Eq)]
enum OptKind {
    Bool,
    Number { min: u32, max: u32 },
    Clipboard,
}

const SET_OPTIONS: &[(&str, &str, OptKind)] = &[
    ("ignorecase", "ic", OptKind::Bool),
    ("smartcase", "scs", OptKind::Bool),
    ("expandtab", "et", OptKind::Bool),
    ("tabstop", "ts", OptKind::Number { min: 1, max: 32 }),
    ("shiftwidth", "sw", OptKind::Number { min: 0, max: 32 }),
    ("textwidth", "tw", OptKind::Number { min: 0, max: 1000 }),
    ("clipboard", "cb", OptKind::Clipboard),
];

fn find_option(name: &str) -> Option<(&'static str, OptKind)> {
    SET_OPTIONS
        .iter()
        .find(|(full, short, _)| name == *full || name == *short)
        .map(|(full, _, kind)| (*full, *kind))
}

/// `set clipboard` の値: つなぐ・つながない・前のまま。
pub const CLIPBOARD_ON: &str = "unnamed";
pub const CLIPBOARD_OFF: &str = "";
pub const CLIPBOARD_KEEP: &str = "keep";

/// let の値の後ろの ` "…`（コメント）を除いて読む。Vim は値のあとのコメントを許す。
fn let_value(raw: &str) -> Option<String> {
    if let Some(v) = let_string(raw) {
        return Some(v);
    }
    // 空白のあとの " から後ろをコメントとみなし、前から順に試す
    let bytes: Vec<(usize, char)> = raw.char_indices().collect();
    for w in bytes.windows(2) {
        let ((_, a), (i, b)) = (w[0], w[1]);
        if b == '"' && a.is_whitespace() {
            if let Some(v) = let_string(&raw[..i]) {
                return Some(v);
            }
        }
    }
    None
}

/// `set` の 1 項目を読む。読めなければ理由を返す。
fn set_item(item: &str) -> Result<(&'static str, OptionValue), String> {
    let unknown = || format!("知らない set の項目です: {item}");
    // name=value / name:value / name+=value / name^=value / name-=value
    if let Some(pos) = item.find(['=', ':']) {
        let (mut name, value) = (&item[..pos], &item[pos + 1..]);
        let mut op = ' ';
        if let Some(n) = name.strip_suffix(['+', '^', '-']) {
            op = name.chars().last().unwrap_or(' ');
            name = n;
        }
        let (full, kind) = find_option(name).ok_or_else(unknown)?;
        return match kind {
            OptKind::Number { min, max } if op == ' ' => value
                .parse::<u32>()
                .ok()
                .filter(|n| (min..=max).contains(n))
                .map(|n| (full, OptionValue::Number(n)))
                .ok_or_else(|| format!("{} の値は {min}〜{max} にしてください", full)),
            OptKind::Clipboard => {
                // unnamed か unnamedplus を含めば、OS のクリップボードとつなぐ（Q-036 の決定 6）。
                // = は置き換え、+=・^= は足す、-= は除く（Vim と同じ）。変わらないときは keep
                let has = value
                    .split(',')
                    .any(|v| v == "unnamed" || v == "unnamedplus");
                let v = match (op, has) {
                    (' ', true) | ('+' | '^', true) => CLIPBOARD_ON,
                    (' ', false) | ('-', true) => CLIPBOARD_OFF,
                    _ => CLIPBOARD_KEEP,
                };
                Ok((full, OptionValue::Text(v.to_string())))
            }
            _ => Err(reason::SET_BAD_VALUE.to_string()),
        };
    }
    if let Some((full, OptKind::Bool)) = find_option(item) {
        return Ok((full, OptionValue::Bool(true)));
    }
    if let Some(name) = item.strip_prefix("no") {
        if let Some((full, OptKind::Bool)) = find_option(name) {
            // 検索はいつも ignorecase・smartcase の動き（@replit/codemirror-vim の決まり）で、切れない
            if matches!(full, "ignorecase" | "smartcase") {
                return Err(reason::CASE_ALWAYS.to_string());
            }
            return Ok((full, OptionValue::Bool(false)));
        }
    }
    Err(unknown())
}

/// vimrc の中身を読む。
pub fn parse(text: &str) -> VimrcResult {
    let mut r = VimrcResult::empty();
    let mut skipped: Vec<Skipped> = Vec::new();
    // この vimrc で足した割り当て（足した順）。unmap で外せるのはこれだけ（Vim の既定のキーは外さない）
    let mut user_maps: Vec<(String, Option<VimContext>)> = Vec::new();
    let mut leader = DEFAULT_LEADER.to_string();
    let mut local_leader = DEFAULT_LEADER.to_string();
    for (line, raw) in logical_lines(text) {
        let body = raw.trim();
        let mut skip = |reason: &str| {
            skipped.push(Skipped {
                line,
                text: shorten(body),
                reason: reason.to_string(),
            })
        };
        if body.is_empty() || body.starts_with('"') {
            continue;
        }
        // :set のように先頭に : を付けた書き方も読む
        let cmdline = body.trim_start_matches(':').trim_start();
        let (word_raw, rest) = split_word(cmdline);
        let (word, bang) = match word_raw.strip_suffix('!') {
            Some(w) => (w, true),
            None => (word_raw, false),
        };

        if let Some(cmd) = map_cmd(word, bang) {
            match cmd {
                MapCmd::Map { context, noremap } => {
                    let Ok(context) = context else {
                        skip(reason::NO_MODE);
                        continue;
                    };
                    let Ok(rest) = strip_map_args(rest) else {
                        skip(reason::EXPR);
                        continue;
                    };
                    let (lhs, rhs) = split_word(rest);
                    let rhs = rhs.trim_end();
                    if lhs.is_empty() {
                        skip(reason::NO_LHS);
                        continue;
                    }
                    if rhs.is_empty() {
                        skip(reason::NO_RHS);
                        continue;
                    }
                    if lhs.starts_with(':') && lhs != ":" {
                        skip(reason::EX_LHS);
                        continue;
                    }
                    if has_bare_bar(rhs) {
                        skip(reason::BAR);
                        continue;
                    }
                    let fix = |s: &str| {
                        let s = replace_ci(s, "<leader>", &leader_keys(&leader));
                        normalize_keys(&unescape_bar(&replace_ci(
                            &s,
                            "<localleader>",
                            &leader_keys(&local_leader),
                        )))
                    };
                    let lhs = fix(lhs);
                    let rhs = fix(rhs);
                    if let Some(name) = unknown_key_name(&lhs).or_else(|| unknown_key_name(&rhs)) {
                        skip(&format!("{}: {name}", reason::UNKNOWN_KEY));
                        continue;
                    }
                    user_maps.push((lhs.clone(), context));
                    r.mappings.push(Mapping {
                        line,
                        kind: MapKind::Map,
                        context,
                        lhs,
                        rhs,
                        noremap,
                    });
                }
                MapCmd::Unmap { context } => {
                    let Ok(context) = context else {
                        skip(reason::NO_MODE);
                        continue;
                    };
                    // unmap に <expr> は付かないので、付いていても読んで捨てる
                    let rest = strip_map_args(rest).unwrap_or(rest);
                    let lhs = rest.trim_end();
                    if lhs.is_empty() {
                        skip(reason::NO_LHS);
                        continue;
                    }
                    let lhs = replace_ci(lhs, "<leader>", &leader_keys(&leader));
                    let lhs = replace_ci(&lhs, "<localleader>", &leader_keys(&local_leader));
                    let lhs = normalize_keys(&unescape_bar(&lhs));
                    // 外せるのは、この vimrc で同じモードに足したもの（いちばん新しいもの）だけ。
                    // Vim の既定のキーを外すと @replit/codemirror-vim の表が崩れるので、読まない
                    let Some(i) = user_maps
                        .iter()
                        .rposition(|(k, c)| *k == lhs && *c == context)
                    else {
                        let other = user_maps.iter().any(|(k, _)| *k == lhs);
                        skip(if other {
                            reason::UNMAP_OTHER_MODE
                        } else {
                            reason::UNMAP_DEFAULT
                        });
                        continue;
                    };
                    user_maps.remove(i);
                    r.mappings.push(Mapping {
                        line,
                        kind: MapKind::Unmap,
                        context,
                        lhs,
                        rhs: String::new(),
                        noremap: false,
                    });
                }
                MapCmd::Mapclear { context } => {
                    let Ok(context) = context else {
                        skip(reason::NO_MODE);
                        continue;
                    };
                    match context {
                        None => user_maps.clear(),
                        Some(c) => user_maps.retain(|(_, uc)| *uc != Some(c)),
                    }
                    r.mappings.push(Mapping {
                        line,
                        kind: MapKind::Mapclear,
                        context,
                        lhs: String::new(),
                        rhs: String::new(),
                        noremap: false,
                    });
                }
            }
            continue;
        }

        if !bang && word == "let" {
            let Some((name, value)) = rest.split_once('=') else {
                skip(reason::LET);
                continue;
            };
            let name = name.trim().trim_start_matches("g:");
            let target = match name {
                "mapleader" => &mut leader,
                "maplocalleader" => &mut local_leader,
                _ => {
                    skip(reason::LET);
                    continue;
                }
            };
            match let_value(value) {
                // 空の mapleader は、Vim と同じく既定の \\ にする
                Some(v) if v.is_empty() => *target = DEFAULT_LEADER.to_string(),
                Some(v) => *target = v,
                None => skip(reason::LET_VALUE),
            }
            continue;
        }

        if !bang
            && matches!(
                word,
                "set" | "se" | "setlocal" | "setl" | "setglobal" | "setg"
            )
        {
            // 行の後ろの "…（コメント）を除く
            let items = match rest.find(" \"") {
                Some(i) => &rest[..i],
                None => rest,
            };
            let items: Vec<&str> = items.split_whitespace().collect();
            if items.is_empty() {
                skip(reason::SET_EMPTY);
                continue;
            }
            for item in items {
                match set_item(item) {
                    Ok((name, value)) => r.options.push(VimOption {
                        line,
                        name: name.to_string(),
                        value,
                    }),
                    Err(why) => skip(&why),
                }
            }
            continue;
        }

        skip(reason::UNSUPPORTED);
    }
    r.leader = leader;
    r.skipped = skipped;
    r
}

#[cfg(test)]
mod tests {
    use super::*;

    fn maps(text: &str) -> Vec<Mapping> {
        parse(text).mappings
    }

    #[test]
    fn empty_and_comments_are_passed_without_notice() {
        let r = parse("\n   \n\" コメント\n  \" 字下げしたコメント\n");
        assert_eq!(r, VimrcResult::empty());
    }

    #[test]
    fn map_commands_and_modes() {
        let text = "nnoremap j gj\nnmap Q gq\nvnoremap < <gv\nxnoremap > >gv\ninoremap jk <Esc>\nmap H ^\nnoremap L $\nonoremap w iw\nmap! <C-l> <Right>\nimap <C-a> <Home>";
        let got: Vec<_> = maps(text)
            .into_iter()
            .map(|m| (m.line, m.context, m.lhs, m.rhs, m.noremap))
            .collect();
        use VimContext::*;
        assert_eq!(
            got,
            vec![
                (1, Some(Normal), "j".into(), "gj".into(), true),
                (2, Some(Normal), "Q".into(), "gq".into(), false),
                (3, Some(Visual), "<".into(), "<gv".into(), true),
                (4, Some(Visual), ">".into(), ">gv".into(), true),
                (5, Some(Insert), "jk".into(), "<Esc>".into(), true),
                (6, None, "H".into(), "^".into(), false),
                (7, None, "L".into(), "$".into(), true),
                (8, Some(OperatorPending), "w".into(), "iw".into(), true),
                (9, Some(Insert), "<C-l>".into(), "<Right>".into(), false),
                (10, Some(Insert), "<C-a>".into(), "<Home>".into(), false),
            ]
        );
    }

    #[test]
    fn abbreviations_are_read() {
        let r = parse(
            "nn x dd\nno y yy\nino jj <Esc>\nvn v V\nxn q Q\nnm a b\nnun x\nvu v\niu jj\nmapc",
        );
        assert!(r.skipped.is_empty(), "{:?}", r.skipped);
        assert_eq!(r.mappings.len(), 10);
        // 短すぎる略し方（no の 1 文字 n など）は読まない
        let r = parse("n x dd\nma x y");
        assert_eq!(r.mappings.len(), 0);
        assert_eq!(r.skipped.len(), 2);
    }

    #[test]
    fn leader_is_replaced_from_that_line_on() {
        let text = "nnoremap <leader>a A\nlet mapleader = \",\"\nnnoremap <Leader>w :w<CR>\nlet g:mapleader = \"\\<Space>\"\nnnoremap <LEADER>q :q<CR>";
        let r = parse(text);
        let lhs: Vec<_> = r.mappings.iter().map(|m| m.lhs.as_str()).collect();
        assert_eq!(lhs, ["\\a", ",w", "<Space>q"]);
        assert_eq!(r.leader, " ");
        assert!(r.skipped.is_empty());
        // 値の後ろのコメントは除く
        let r = parse("let mapleader = \",\"  \" カンマ\nnnoremap <Leader>w :w<CR>");
        assert!(r.skipped.is_empty(), "{:?}", r.skipped);
        assert_eq!(r.mappings[0].lhs, ",w");
        let r = parse("let maplocalleader = '_'\nnnoremap <LocalLeader>x y");
        assert_eq!(r.mappings[0].lhs, "_x");
        // 空の mapleader は既定の \\ に戻す（<Leader>w が w を奪わない）
        let r = parse("let mapleader = \"\"\nnnoremap <Leader>w :w<CR>");
        assert_eq!(r.mappings[0].lhs, "\\w");
        assert_eq!(r.leader, "\\");
        // < はそのまま（codemirror-vim は押した < をそのまま < と名付ける）
        let r = parse("let mapleader = '<'\nnnoremap <Leader>a x");
        assert_eq!(r.mappings[0].lhs, "<a");
    }

    #[test]
    fn map_arguments() {
        let r = parse("nnoremap <silent> <buffer> <C-s> :w<CR>\nnnoremap <expr> j v:count ? 'j' : 'gj'\nnnoremap <script> x y\ninoremap <silent><expr> <Tab> pumvisible() ? 1 : 2");
        assert_eq!(r.mappings.len(), 1);
        assert_eq!(r.mappings[0].lhs, "<C-s>");
        assert_eq!(r.mappings[0].rhs, ":w<CR>");
        assert_eq!(
            r.skipped
                .iter()
                .map(|s| (s.line, s.reason.as_str()))
                .collect::<Vec<_>>(),
            [(2, reason::EXPR), (3, reason::EXPR), (4, reason::EXPR)]
        );
        let r = parse("nnoremap <Silent><Buffer>x y\nnunmap <silent><buffer> x");
        assert_eq!(r.mappings[0].lhs, "x");
        assert_eq!(r.mappings[0].rhs, "y");
        assert_eq!(r.mappings[1].lhs, "x");
        assert!(r.skipped.is_empty());
    }

    #[test]
    fn unmap_and_mapclear() {
        // 外せるのは、この vimrc で前に同じモードで足したものだけ（Vim の既定のキーは外さない）
        let r = parse(
            "nnoremap <leader>x y\nmap <C-a> b\ninoremap jk <Esc>\nunmap <C-a>\nnunmap <silent> <leader>x\niunmap jk\nunmap <C-a>\nmapclear\nimapclear\nsunmap x\nnunmap j\nnmap q w\nvmap q w\nnmapclear\nnunmap q\nvunmap q",
        );
        let got: Vec<_> = r
            .mappings
            .iter()
            .filter(|m| m.kind != MapKind::Map)
            .map(|m| (m.kind, m.context, m.lhs.as_str()))
            .collect();
        use VimContext::*;
        assert_eq!(
            got,
            [
                (MapKind::Unmap, None, "<C-a>"),
                (MapKind::Unmap, Some(Normal), "\\x"),
                (MapKind::Unmap, Some(Insert), "jk"),
                (MapKind::Mapclear, None, ""),
                (MapKind::Mapclear, Some(Insert), ""),
                (MapKind::Mapclear, Some(Normal), ""),
                (MapKind::Unmap, Some(Visual), "q"),
            ]
        );
        let skipped: Vec<_> = r
            .skipped
            .iter()
            .map(|s| (s.line, s.reason.as_str()))
            .collect();
        assert_eq!(
            skipped,
            [
                (7, reason::UNMAP_DEFAULT),
                (10, reason::NO_MODE),
                (11, reason::UNMAP_DEFAULT),
                (15, reason::UNMAP_OTHER_MODE),
            ]
        );
    }

    #[test]
    fn unreadable_lines_are_skipped_with_reasons() {
        let text = "set nocompatible\nPlug 'tpope/vim-surround'\nautocmd BufWrite * :w\nfunction! Foo()\n  echo 1\nendfunction\nsyntax on\nnnoremap x\nnnoremap\nnnoremap a b | echo 1\nnnoremap :W :w\ncnoremap <C-a> <Home>\nlet g:foo = 1\nlet mapleader = ,";
        let r = parse(text);
        let got: Vec<_> = r
            .skipped
            .iter()
            .map(|s| (s.line, s.reason.as_str()))
            .collect();
        assert_eq!(
            got,
            [
                (1, "知らない set の項目です: nocompatible"),
                (2, reason::UNSUPPORTED),
                (3, reason::UNSUPPORTED),
                (4, reason::UNSUPPORTED),
                (5, reason::UNSUPPORTED),
                (6, reason::UNSUPPORTED),
                (7, reason::UNSUPPORTED),
                (8, reason::NO_RHS),
                (9, reason::NO_LHS),
                (10, reason::BAR),
                (11, reason::EX_LHS),
                (12, reason::NO_MODE),
                (13, reason::LET),
                (14, reason::LET_VALUE),
            ]
        );
        assert!(r.mappings.is_empty());
    }

    #[test]
    fn key_names_are_written_like_codemirror_vim() {
        let n = normalize_keys;
        assert_eq!(n("<C-J>"), "<C-j>");
        assert_eq!(n("<c-h>"), "<C-h>");
        assert_eq!(n("<C-w>h"), "<C-w>h");
        assert_eq!(n("<c-s-a>"), "<C-S-A>");
        assert_eq!(n("<s-c-a>"), "<C-S-A>");
        assert_eq!(n("<a-x>"), "<A-x>");
        assert_eq!(n("<m-x>"), "<M-x>");
        assert_eq!(n("<space>"), "<Space>");
        assert_eq!(n(":w<cr>"), ":w<CR>");
        assert_eq!(n("<Enter><esc><bs><TAB>"), "<CR><Esc><BS><Tab>");
        assert_eq!(n("<s-tab>"), "<S-Tab>");
        assert_eq!(n("<S-a>"), "A");
        assert_eq!(n("<f5><S-F12>"), "<F5><S-F12>");
        assert_eq!(n("<C-->"), "<C-->");
        assert_eq!(n("<C-;>"), "<C-;>");
        assert_eq!(n("<lt>"), "<");
        assert_eq!(n("<pageup>"), "<PageUp>");
        assert_eq!(n("<Bslash>"), "\\");
        assert_eq!(n("<C-r><register>"), "<C-r><register>");
        assert_eq!(n("<Plug>(foo)"), "<Plug>(foo)");
        assert_eq!(n("<gv"), "<gv");
        assert_eq!(n("a < b"), "a < b");
        assert_eq!(n("<x-a>"), "<x-a>");
        assert_eq!(n("<F99>"), "<F99>");
        // 左辺と右辺の両方をそろえる
        let r = parse("nnoremap <C-J> <c-d>");
        assert_eq!(r.mappings[0].lhs, "<C-j>");
        assert_eq!(r.mappings[0].rhs, "<C-d>");
        let r = parse("nnoremap <c-h> x\nnunmap <C-H>");
        assert!(r.skipped.is_empty(), "{:?}", r.skipped);
        // 読めないキーの名前がある割り当ては飛ばす（押しても効かないため）
        let r = parse("nnoremap <Help> x\nnmap <leader>s <Plug>(foo)\nnnoremap <Bslash> :noh<CR>\nnnoremap x :s/<a>/b/<CR>");
        let reasons: Vec<_> = r
            .skipped
            .iter()
            .map(|s| (s.line, s.reason.clone()))
            .collect();
        assert_eq!(
            reasons,
            [
                (1, format!("{}: <Help>", reason::UNKNOWN_KEY)),
                (2, format!("{}: <Plug>", reason::UNKNOWN_KEY)),
            ]
        );
        assert_eq!(r.mappings[0].lhs, "\\");
    }

    #[test]
    fn bar_escapes_are_kept_as_bar() {
        let r = parse("nnoremap a b\\|c\nnnoremap d e<Bar>f");
        assert_eq!(r.mappings[0].rhs, "b|c");
        assert_eq!(r.mappings[1].rhs, "e|f");
    }

    #[test]
    fn set_options() {
        let r = parse(
            "set ignorecase smartcase\nse ts=4 sw=2 et\nset noic tw=80\n:set clipboard=unnamedplus\nset clipboard^=unnamed,autoselect\nset clipboard=autoselect \" コメント\nset clipboard-=unnamed\nset clipboard+=autoselect\nset clipboard-=autoselect",
        );
        let got: Vec<_> = r
            .options
            .iter()
            .map(|o| (o.line, o.name.as_str(), o.value.clone()))
            .collect();
        use OptionValue::*;
        assert_eq!(
            got,
            [
                (1, "ignorecase", Bool(true)),
                (1, "smartcase", Bool(true)),
                (2, "tabstop", Number(4)),
                (2, "shiftwidth", Number(2)),
                (2, "expandtab", Bool(true)),
                (3, "textwidth", Number(80)),
                (4, "clipboard", Text("unnamed".into())),
                (5, "clipboard", Text("unnamed".into())),
                (6, "clipboard", Text(String::new())),
                (7, "clipboard", Text(String::new())),
                (8, "clipboard", Text("keep".into())),
                (9, "clipboard", Text("keep".into())),
            ]
        );
        assert_eq!(r.skipped.len(), 1);
        assert_eq!(r.skipped[0].reason, reason::CASE_ALWAYS);
    }

    #[test]
    fn set_with_unknown_or_bad_items_skips_only_those_items() {
        let r = parse("set ic number ts=99 sw=x et=1\nset");
        assert_eq!(r.options.len(), 1);
        let reasons: Vec<_> = r.skipped.iter().map(|s| s.reason.as_str()).collect();
        assert_eq!(
            reasons,
            [
                "知らない set の項目です: number",
                "tabstop の値は 1〜32 にしてください",
                "shiftwidth の値は 0〜32 にしてください",
                reason::SET_BAD_VALUE,
                reason::SET_EMPTY,
            ]
        );
    }

    #[test]
    fn line_continuation_joins_and_keeps_the_first_line_number() {
        let r = parse("\" x\nnnoremap a\n      \\ b\n\\ c");
        assert_eq!(r.mappings.len(), 1);
        assert_eq!(r.mappings[0].line, 2);
        assert_eq!(r.mappings[0].rhs, "b c");
        // 前の行がない続きの行は、ふつうの行として読む（ここでは読めない）
        let r = parse("\\ nnoremap a b");
        assert_eq!(r.skipped.len(), 1);
    }

    #[test]
    fn long_lines_are_shortened_in_the_list() {
        let long = format!("Plug '{}'", "x".repeat(200));
        let r = parse(&long);
        assert_eq!(r.skipped[0].text.chars().count(), SKIPPED_TEXT_MAX);
        assert!(r.skipped[0].text.ends_with('…'));
    }

    #[test]
    fn crlf_and_bom_are_handled() {
        let r = parse("\u{feff}nnoremap a b\r\nset ic\r\n");
        assert_eq!(r.mappings[0].rhs, "b");
        assert_eq!(r.options.len(), 1);
        assert!(r.skipped.is_empty());
    }

    #[test]
    fn let_strings() {
        assert_eq!(let_string("','"), Some(",".into()));
        assert_eq!(let_string("'it''s'"), Some("it's".into()));
        assert_eq!(let_string("\"\\\\\""), Some("\\".into()));
        assert_eq!(let_string("\"\\<Space>\""), Some(" ".into()));
        assert_eq!(let_string("\"\\<F1>\""), None);
        assert_eq!(let_string("\"a\"b\""), None);
        assert_eq!(let_string(","), None);
    }

    #[test]
    fn json_shape() {
        let r = parse("nnoremap a b\nset ic\nfoo");
        let v = serde_json::to_value(&r).unwrap();
        assert_eq!(v["leader"], "\\");
        assert_eq!(v["mappings"][0]["kind"], "map");
        assert_eq!(v["mappings"][0]["context"], "normal");
        assert_eq!(v["mappings"][0]["noremap"], true);
        assert_eq!(v["options"][0]["value"], true);
        assert_eq!(v["skipped"][0]["line"], 3);
        let r = parse("onoremap a b\nmap x y");
        let v = serde_json::to_value(&r).unwrap();
        assert_eq!(v["mappings"][0]["context"], "operatorPending");
        assert!(v["mappings"][1]["context"].is_null());
    }
}
