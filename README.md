# Immobilien-Kalkulator

Kalkulationstool für Kapitalanlage-Immobilien (ETW und Mehrfamilienhaus).

- Zugang per PIN; die PIN wird serverseitig in Supabase geprüft (bcrypt-Hash, Sperre nach 20 Fehlversuchen / 15 Min.).
- Daten liegen zentral in Supabase (Tabelle `immo_store`, Sicherungen in `immo_history`), Zugriff nur über die RPC-Funktionen `immo_load` / `immo_save`.
- Optimiert für Laptop, iPad und Handy.
