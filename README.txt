NIHONGO MASTER 1.0 — offline Japanese learning for Windows 10/11 (64-bit)
=========================================================================

START
  Installer:  run NihongoMaster-Setup.exe, then use the "Nihongo Master" shortcut on the desktop or Start menu.
  Portable:   extract NihongoMaster-Portable.zip anywhere and double-click NihongoMaster.exe.
  Windows SmartScreen may say "Windows protected your PC" because the program is not code-signed:
  click "More info" → "Run anyway".

WHAT RUNS
  NihongoMaster.exe starts the bundled engine (runtime\node.exe + app\server.js, local only: 127.0.0.1) and
  opens the interface in a Microsoft Edge application window (Edge is part of Windows 10/11).
  No internet connection, account or paid service is needed.

YOUR DATA
  Installed version: %LOCALAPPDATA%\NihongoMaster   (user.db = SQLite database, backups\ = automatic daily backups)
  Portable version:  UserData\ next to NihongoMaster.exe
  Uninstalling keeps your data unless you choose to delete it.

TURKISH MEANINGS
  Settings → Content → "Import curated dataset": select JLPT_Kanji_Source_Data.zip, the N1 checkpoint ZIP,
  n*_*.txt files or JLPT_Complete_Kanji_Tracker.xlsx. Turkish meanings, priorities and curated words are merged.

AUDIO
  Uses Windows voices. For Japanese: Settings → Time & language → Speech → Add voices → Japanese (日本語).
  For Turkish: add the Türkçe voice the same way. Restart Nihongo Master afterwards.

TROUBLESHOOTING
  Logs: launcher.log and server.log in the data folder.
