pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("pin-memo の起動に失敗しました");
}
