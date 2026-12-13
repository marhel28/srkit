# srkit

Frontend Dashboard **SR Kit (Stroke Rehabilitation Kit)**: sistem monitoring dan evaluasi latihan rehabilitasi pasien stroke terintegrasi Google Sheets & Google Apps Script REST API.

## Berkas

| Berkas | Isi |
|---|---|
| `index.html` | Markup Vue 3 (login, portal pasien, dashboard klinis, 5 modal) |
| `app.js` | State, role portal, Chart.js, modal focus handling, pemicu cetak |
| `api.js` | Klien fetch ke Apps Script dan fallback LocalStorage |
| `report.js` | Pembentuk baris untuk dokumen cetak A4 (tanpa Vue, tanpa DOM) |
| `style.css` | Token warna, komponen layar |
| `print.css` | Dokumen cetak A4 (`@media print`) dan seluruh kelas `.rp-*` |
| `DESIGN.md` | Arah desain, palet terverifikasi WCAG, spesifikasi dokumen cetak |

Tidak ada build step. Buka `index.html` langsung, atau:

```bash
npx serve .
# atau
python -m http.server 8000
```

## Cetak

Tombol **Cetak Ringkasan** (portal pasien dan modal detail pasien) menghasilkan satu dokumen A4 portrait berisi kop laporan, identitas pasien, ringkasan klinis, hasil sesi alat terakhir, riwayat sesi, dan blok tanda tangan. Grafik tidak dicetak; angka yang sama sudah ada di tabel.

Untuk hasil paling bersih, matikan opsi **Headers and footers** pada dialog print browser. Nomor halaman berasal dari opsi tersebut, bukan dari aplikasi.
