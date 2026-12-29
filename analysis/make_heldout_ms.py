"""FROZEN MALAY TEST SET (queued plan item 3, owner 29 Dec 2026): 100 scams and 100 genuine messages in
Bahasa Melayu, Malaysian-style, all FICTIONAL (invented brands and agencies, dummy numbers, .invalid links).

Written and frozen BEFORE it is measured: data/synthetic/ms_heldout.jsonl and its SHA-256 in
data/synthetic/ms_heldout.sha256. Never used to write or tune rules. Brands, templates and wording are
different from the rule practice set (rules/dev) and the golden cases. The genuine half includes hard
negatives: real-looking bank, courier, bill and family messages that mention codes, payments or links.

Written by the build assistant, who also wrote the rules and the Malay word lists, and who is not a fluent
Malay speaker: it checks the assistant's own blind spots only. It is NOT proof that JAGA works on real
Malaysian messages; that needs human-written messages reviewed by a fluent speaker (TBD-17).

  python -I -X utf8 analysis/make_heldout_ms.py      (refuses to overwrite a frozen set)
"""
import hashlib
import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'data' / 'synthetic' / 'ms_heldout.jsonl'
SUM = ROOT / 'data' / 'synthetic' / 'ms_heldout.sha256'
GEN = 'build-assistant, analysis/make_heldout_ms.py (frozen Malay test set, 29 Dec 2026)'

BANKS = ['Bank Rimba', 'Bank Nipah', 'Bank Gelam', 'Bank Mersawa', 'Bank Keruing Islamik']
WALLETS = ['BayarKu', 'DompetSegar', 'TapLaju Pay']
COURIERS = ['Pantas Kurier', 'KirimCepat', 'Laluan Ekspres']
UTILS = ['Elektrik Utara', 'Air Bistari', 'TeleSiput', 'Gentian Rakyat']
SHOPS = ['Kedai Runcit Pak Ali', 'Pasar Raya Seri', 'Klinik Damai', 'Farmasi Cahaya', 'Kedai Kek Melur']
AGENCIES = ['Jabatan Contoh Negeri', 'Pejabat Polis Contoh', 'Mahkamah Contoh']
PEOPLE = ['Kak Yati', 'Abang Din', 'Adik Sofea', 'Mak Long', 'Pak Usu']
DAYS = ['3 Jan', '12 Jan', '20 Jan', '2 Feb', '15 Feb']


def mob(r):
    return f'01{r.choice("1234679")}-{r.randint(100, 999)} {r.randint(1000, 9999)}'


def link(r, word):
    return f'https://{word}-{r.choice(["sah", "semak", "my", "online"])}.invalid/{r.choice(["log", "bayar", "kemas", "tuntut"])}'


SCAMS = [
    lambda r: f'{r.choice(BANKS)}: Akaun anda disekat sementara kerana log masuk luar biasa. Sahkan identiti di {link(r, "rimba")} dalam masa 12 jam.',
    lambda r: f'Makluman {r.choice(BANKS)}: kad debit anda akan ditamatkan hari ini. Kemas kini maklumat di {link(r, "kad")} untuk elak gangguan.',
    lambda r: f'Hai, ini pegawai {r.choice(BANKS)}. Kami terima transaksi RM{r.randint(2, 9)},{r.randint(100, 999)} yang mencurigakan. Sila baca kod 6 digit yang kami hantar untuk membatalkannya.',
    lambda r: f'{r.choice(["Saya", "Maaf, saya", "Eh sorry, saya"])} tersalah hantar kod TAC ke nombor {r.choice(["awak", "anda", "kak"])}. Boleh tolong {r.choice(["forward", "hantar", "bagi"])} kod tu kepada saya? {r.choice(["Penting sangat.", "Urgent.", "Cepat sikit ya.", "Terima kasih."])}',
    lambda r: f'{r.choice(AGENCIES)}: Nama anda disenaraikan dalam siasatan penggubahan wang haram. Hubungi pegawai penyiasat di {mob(r)} sebelum waran dikeluarkan.',
    lambda r: f'Notis daripada {r.choice(AGENCIES)}: anda gagal hadir ke mahkamah. Jelaskan denda RM{r.randint(3, 9)}00 hari ini atau tindakan tangkap akan diambil.',
    lambda r: f'{r.choice(AGENCIES)}: Untuk melindungi simpanan anda semasa siasatan, pindahkan {r.choice(["semua wang", "simpanan anda", "RM" + str(r.randint(5, 40)) + ",000"])} ke akaun selamat yang diberi oleh pegawai kami. {r.choice(["Jangan beritahu bank anda.", "Rahsiakan daripada keluarga.", "Ini sulit."])}',
    lambda r: f'Mak, ni Aiman. Handphone rosak, ni nombor baru saya. Boleh pinjam RM{r.randint(3, 9)}00 dulu? Esok saya ganti.',
    lambda r: f'Ayah, saya kemalangan dan perlu bayar hospital sekarang. Tolong bank in RM{r.randint(1, 4)},000 ke akaun kawan saya {r.randint(1000000000, 9999999999)}. Jangan cakap kat mak dulu.',
    lambda r: f'{r.choice(COURIERS)}: Bungkusan anda tidak dapat dihantar kerana alamat tidak lengkap. Bayar caj RM{r.randint(1, 5)}.{r.randint(10, 99)} di {link(r, "kurier")} untuk hantar semula.',
    lambda r: f'Bungkusan antarabangsa anda ditahan di kastam. Bayar duti pelepasan RM{r.randint(150, 450)} hari ini atau barang dihantar balik.',
    lambda r: f'Tahniah! Nombor anda menang cabutan bertuah {r.choice(SHOPS)} bernilai RM{r.randint(3, 9)},000. Tuntut di {link(r, "hadiah")} sebelum tengah malam.',
    lambda r: f'Anda layak terima baucar RM{r.randint(2, 5)}00. Untuk terima hadiah, bayar cukai RM{r.randint(30, 90)} dahulu.',
    lambda r: f'Kerja sambilan dari rumah! Like dan share video, gaji harian RM{r.randint(100, 400)}. Whatsapp {mob(r)} sekarang.',
    lambda r: f'Tugasan mudah: beri ulasan produk, dapat komisen {r.randint(10, 30)}%. Top up RM{r.randint(1, 3)}00 untuk buka tugasan VIP.',
    lambda r: f'Pelaburan emas dengan pulangan dijamin {r.randint(20, 50)}% sebulan. Tanpa risiko. Daftar di {link(r, "emas")}.',
    lambda r: f'Sertai kumpulan saham kami, ahli untung besar setiap hari. Deposit minimum RM{r.randint(3, 9)}00, slot terhad!',
    lambda r: f'Pinjaman peribadi RM{r.randint(10, 50)},000 lulus segera, tanpa semakan CCRIS. Bayar yuran guaman RM{r.randint(200, 600)} dahulu.',
    lambda r: f'{r.choice(WALLETS)}: dompet anda {r.choice(["dibekukan", "digantung", "disekat"])}. Balas dengan nombor IC dan PIN anda untuk aktifkan semula {r.choice(["hari ini", "dalam 24 jam", "segera"])}.',
    lambda r: f'Muat turun aplikasi {r.choice(BANKS)} versi baharu di {link(r, "app")}/bank.apk untuk terus guna perbankan.',
    lambda r: f'{r.choice(["Talian telefon", "Nombor telefon", "Talian mudah alih"])} anda akan diputuskan dalam {r.randint(1, 3)} jam kerana digunakan untuk aktiviti haram. Tekan {r.randint(1, 9)} untuk bercakap dengan pegawai.',
    lambda r: f'Kami mencari pemegang akaun: sewa akaun bank anda kepada syarikat kami dan dapat RM{r.randint(3, 8)}00 seminggu.',
    lambda r: f'Sayang, saya hantar hadiah dari luar negara tapi ditahan kastam. Tolong bayar yuran pelepasan RM{r.randint(500, 1500)} dulu ya.',
    lambda r: f'{r.choice(["Kak", "Abang", "Mak", "Bro"])}, boleh belikan {r.randint(2, 6)} kad tambah nilai RM{r.choice([30, 50, 100])}? Hantar nombor siri kepada saya, nanti saya bayar balik.',
    lambda r: f'Telefon anda dijangkiti virus yang boleh mencuri wang bank. Pasang aplikasi keselamatan kami di {link(r, "selamat")} sekarang.',
]

GENUINE = [
    lambda r: f'{r.choice(BANKS)}: TAC anda ialah {r.randint(100000, 999999)} untuk pindahan RM{r.randint(50, 900)}. Jangan kongsi TAC ini dengan sesiapa.',
    lambda r: f'{r.choice(BANKS)}: Kad anda berakhir {r.randint(1000, 9999)} digunakan untuk RM{r.randint(10, 300)}.{r.randint(10, 99)} di {r.choice(SHOPS)}. Jika bukan anda, hubungi nombor di belakang kad.',
    lambda r: f'{r.choice(BANKS)}: Penyata bulanan anda sudah tersedia dalam aplikasi. Kami tidak akan sekali-kali meminta kata laluan anda melalui SMS.',
    lambda r: f'{r.choice(WALLETS)}: Anda menerima RM{r.randint(5, 200)}.00 daripada {r.choice(PEOPLE)}. Baki terkini boleh dilihat dalam aplikasi.',
    lambda r: f'{r.choice(COURIERS)}: Bungkusan {r.choice("ABCDE")}{r.randint(10000000, 99999999)}MY akan dihantar hari ini antara 2 hingga 6 petang.',
    lambda r: f'{r.choice(COURIERS)}: Bungkusan anda telah diterima di pondok pengawal pada {r.randint(1, 9)}.{r.randint(10, 59)} petang. Terima kasih.',
    lambda r: f'{r.choice(UTILS)}: Bil bulan ini RM{r.randint(40, 250)}.{r.randint(10, 99)}, perlu dibayar sebelum {r.choice(DAYS)}. Bayar melalui aplikasi rasmi atau kaunter.',
    lambda r: f'{r.choice(UTILS)}: Bekalan akan terganggu pada {r.choice(DAYS)} dari 9 pagi hingga 3 petang kerana kerja penyelenggaraan.',
    lambda r: f'{r.choice(SHOPS)}: Pesanan anda sedia untuk diambil. Sila tunjukkan nombor pesanan {r.randint(1000, 9999)} di kaunter.',
    lambda r: f'{r.choice(SHOPS)}: Temujanji anda pada {r.choice(DAYS)} jam {r.randint(9, 11)} pagi. Balas YA untuk sahkan atau TIDAK untuk batal.',
    lambda r: f'{r.choice(["Mak", "Ayah", "Kak", "Abang"])}, dah sampai {r.choice(["rumah kawan", "asrama", "stesen bas", "pejabat"])}. Nanti {r.choice(["malam", "petang", "lepas maghrib"])} saya call. Jangan risau.',
    lambda r: f'Abang, boleh transfer RM{r.randint(10, 60)} untuk duit makan tengah hari tadi? Akaun sama macam biasa.',
    lambda r: f'{r.choice(PEOPLE)}: Jangan lupa mesyuarat PIBG esok jam 8 malam di dewan sekolah.',
    lambda r: f'Ini nombor baru saya, nombor lama dah tak guna. Simpan ya. - {r.choice(PEOPLE)}',
    lambda r: f'Tahniah atas {r.choice(["kelahiran cahaya mata", "perkahwinan", "kenaikan pangkat", "rumah baru"])}! Semoga {r.choice(["sihat sentiasa", "bahagia", "dimurahkan rezeki"])}. - {r.choice(PEOPLE)}',
    lambda r: f'{r.choice(AGENCIES)}: Permohonan anda telah diterima. Sila hadir ke kaunter dengan dokumen asal pada {r.choice(DAYS)}.',
    lambda r: f'{r.choice(BANKS)}: Amaran penipuan: pegawai bank tidak akan meminta anda memindahkan wang ke akaun selamat. Laporkan panggilan mencurigakan.',
    lambda r: f'{r.choice(SHOPS)}: Promosi hujung minggu, diskaun 20% untuk semua barangan. Jumpa di kedai!',
    lambda r: f'Kelas {r.choice(["tuisyen", "mengaji", "silat", "piano"])} ditangguhkan ke {r.choice(DAYS)}. Yuran bulan ini boleh dibayar semasa kelas. - Cikgu {r.choice(["Ros", "Hasnah", "Kumar", "Lim"])}',
    lambda r: f'{r.choice(BANKS)}: Kata laluan anda telah ditukar pada {r.choice(DAYS)}. Jika bukan anda, hubungi talian rasmi di belakang kad anda.',
    lambda r: f'Majlis kenduri di rumah {r.choice(PEOPLE)} hari Sabtu ini. Jemput datang sekeluarga.',
    lambda r: f'{r.choice(WALLETS)}: Tambah nilai RM{r.randint(10, 100)} berjaya. Jangan kongsi kod pengesahan anda dengan sesiapa.',
    lambda r: f'Bayaran sewa RM{r.randint(4, 15)}00 bulan ini sudah saya terima. Terima kasih, resit saya hantar {r.choice(["nanti", "esok", "melalui WhatsApp"])}. - Tuan rumah',
    lambda r: f'{r.choice(COURIERS)}: Kami cuba menghantar bungkusan anda pada {r.randint(10, 12)} pagi tetapi tiada orang di rumah. Kami akan cuba lagi {r.choice(["esok", "lusa", "hari Isnin"])}.',
    lambda r: f'{r.choice(["Kakak", "Abang", "Mak"])} dah bank in RM{r.randint(50, 400)} duit {r.choice(["yuran adik", "belanja", "buku"])}. Tolong check ya, kalau tak masuk bagitau.',
]


def main():
    if OUT.exists() and '--force' not in sys.argv:
        sys.exit(f'{OUT.relative_to(ROOT)} is frozen. Use --force only to rebuild it on purpose, before measuring.')
    r = random.Random('jaga-ms-heldout-v1')
    items = []
    for label, tpls, pre in (('scam', SCAMS, 'mh-s'), ('legit', GENUINE, 'mh-g')):
        n = 0
        for k in range(100):
            ti = k % len(tpls)
            seen = {it['text'] for it in items}
            for _ in range(50):
                text = tpls[ti](r)
                if text not in seen:
                    break
            n += 1
            items.append({'id': f'{pre}-{n:03d}', 'family_id': f'{pre}-t{ti:02d}', 'text': text, 'label': label, 'lang': 'ms',
                          'note': 'fictional; frozen Malay test set; ' + GEN})
    raw = ''.join(json.dumps(it, ensure_ascii=False) + '\n' for it in items).encode('utf-8')
    OUT.write_bytes(raw)
    SUM.write_text(hashlib.sha256(raw).hexdigest() + '  ms_heldout.jsonl\n', encoding='utf-8', newline='\n')
    print(f'wrote {len(items)} items to {OUT.relative_to(ROOT)}; sha256 {hashlib.sha256(raw).hexdigest()[:16]}')


if __name__ == '__main__':
    main()
