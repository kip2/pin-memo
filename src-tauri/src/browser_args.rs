//! E2E 用の組み立て（feature `e2e`）で、WebView2 に WebDriver の引数を届ける（詳細設計 2.2、Q&A Q-015）。
//!
//! msedgedriver は環境変数 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` でデバッグ用の口
//! （`--remote-debugging-port`）とデータフォルダ（`--user-data-dir`）を渡す。WebView2 は、アプリが
//! 引数を明示すると（wry は既定で明示する）この環境変数を無視するので、ここで明示する引数に混ぜる。
//! データフォルダは WebView2 の指定（`data_directory`）として渡し、msedgedriver が
//! `DevToolsActivePort` を探す場所と合わせる。

use std::path::PathBuf;

/// wry が引数を明示しないときに使う既定の引数（wry 0.58 の webview2/mod.rs と同じ）。
pub const WRY_DEFAULT_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection";

/// WebDriver 向けの WebView2 の設定。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AutomationArgs {
    /// `additional_browser_args` に渡す引数（wry の既定の引数を含む）
    pub args: String,
    /// `data_directory` に渡すフォルダ（`--user-data-dir` があれば）
    pub user_data_dir: Option<PathBuf>,
}

/// 空白で区切る。二重引用符の中の空白は区切らず、引用符は取り除く。
fn split_args(s: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut quoted = false;
    let mut started = false;
    for c in s.chars() {
        match c {
            '"' => {
                quoted = !quoted;
                started = true;
            }
            c if c.is_whitespace() && !quoted => {
                if started {
                    out.push(std::mem::take(&mut cur));
                    started = false;
                }
            }
            c => {
                cur.push(c);
                started = true;
            }
        }
    }
    if started {
        out.push(cur);
    }
    out
}

fn quote(arg: &str) -> String {
    match arg.split_once('=') {
        Some((k, v)) if v.chars().any(char::is_whitespace) => format!("{k}=\"{v}\""),
        _ if arg.chars().any(char::is_whitespace) => format!("\"{arg}\""),
        _ => arg.to_string(),
    }
}

/// 環境変数の中身から、WebView2 に渡す引数とデータフォルダを決める。空なら `None`（何もしない）。
pub fn from_env_value(value: Option<&str>) -> Option<AutomationArgs> {
    let value = value.map(str::trim).filter(|v| !v.is_empty())?;
    let mut user_data_dir = None;
    let mut rest = vec![WRY_DEFAULT_ARGS.to_string()];
    for arg in split_args(value) {
        match arg.strip_prefix("--user-data-dir=") {
            Some(dir) if !dir.is_empty() => user_data_dir = Some(PathBuf::from(dir)),
            _ => rest.push(quote(&arg)),
        }
    }
    Some(AutomationArgs {
        args: rest.join(" "),
        user_data_dir,
    })
}

/// 今の環境変数から決める。
#[cfg(feature = "e2e")]
pub fn from_env() -> Option<AutomationArgs> {
    from_env_value(
        std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS")
            .ok()
            .as_deref(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn empty_means_nothing_to_do() {
        assert_eq!(from_env_value(None), None);
        assert_eq!(from_env_value(Some("  ")), None);
    }

    #[test]
    fn keeps_wry_defaults_and_adds_driver_args() {
        let a = from_env_value(Some("--remote-debugging-port=0")).unwrap();
        assert_eq!(
            a.args,
            format!("{WRY_DEFAULT_ARGS} --remote-debugging-port=0")
        );
        assert_eq!(a.user_data_dir, None);
    }

    #[test]
    fn user_data_dir_moves_to_data_directory() {
        let a = from_env_value(Some(
            r#"--remote-debugging-port=0 --user-data-dir="C:\Users\runner admin\AppData\Local\Temp\scoped_dir1" --no-first-run"#,
        ))
        .unwrap();
        assert_eq!(
            a.user_data_dir,
            Some(PathBuf::from(
                r"C:\Users\runner admin\AppData\Local\Temp\scoped_dir1"
            ))
        );
        assert_eq!(
            a.args,
            format!("{WRY_DEFAULT_ARGS} --remote-debugging-port=0 --no-first-run")
        );
    }

    #[test]
    fn values_with_spaces_are_quoted_again() {
        let a = from_env_value(Some(r#"--log-file="C:\a b\x.log""#)).unwrap();
        assert_eq!(
            a.args,
            format!(r#"{WRY_DEFAULT_ARGS} --log-file="C:\a b\x.log""#)
        );
    }

    #[test]
    fn split_handles_quotes_and_spaces() {
        assert_eq!(
            split_args(r#"  a "b c"  --d="e f" "#),
            vec!["a".to_string(), "b c".into(), "--d=e f".into()]
        );
    }
}
