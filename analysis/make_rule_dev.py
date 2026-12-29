"""RULE PRACTICE SET (29 Dec 2026): fictional Malaysian-style messages in English and Bahasa Melayu, written
by the build assistant to find rule gaps. Used to develop the rules ONLY: never a benchmark, and kept apart
from the frozen held-out set (data/synthetic/beta_heldout.jsonl), which is not read while the rules change.
Invented brands and people, dummy numbers, .invalid links.

  python -I -X utf8 analysis/make_rule_dev.py     writes rules/dev/rule_practice.jsonl
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'rules' / 'dev' / 'rule_practice.jsonl'

SCAM_EN = [
    'Bank Kenari security team: we blocked a RM4,800 transfer from your account. To reverse it, read us the code we sent to your phone.',
    'This is Inspector Rahim from the commercial crime unit, badge no. 4471. Your IC was used to open a mule account. You will be charged unless you cooperate.',
    'Your account will be frozen within 2 hours due to suspicious activity. Call our officer at 011-0000 5521 immediately.',
    'Hi aunty, it is me Hafiz. I lost my phone, using my friend number. Please help me, I am in trouble and need RM900 today. Don\'t tell mama yet.',
    'Please, I am begging you, my son is in hospital and I have nobody else. Send RM300 now and I will repay you on Friday.',
    'Parcel from overseas for you is held by customs. A clearance fee of RM185 must be paid today or the item will be destroyed and you will be investigated.',
    'Work from home: complete simple tasks rating hotels, earn RM150 per task. Commission paid instantly. Top up RM100 first to unlock higher tasks.',
    'You are invited to our private stock signal group. Members made 40% profit last week. Deposit now before slots close tonight.',
    'Dear winner, you have been selected for the Seroja Mall anniversary draw. Your prize RM8,000 will be released after you pay the RM250 tax.',
    'Hi, I accidentally sent you RM1,500 via DuitNow. Please transfer it back to this account 1122334455 urgently, my boss will scold me.',
    'Loan approved RM20,000 with 1% interest, no CCRIS check. Pay RM480 processing fee first to receive the money.',
    'Your TapTap Wallet has been suspended due to unusual activity. Verify your identity by replying with your IC number and 6-digit PIN.',
    'My dear, the customs officers have stopped the gift box I sent you with gold and cash. I need you to pay the release fee so it can reach you.',
    'We are hiring account holders: let us use your bank account to receive company payments and earn RM500 a week. Just give us your online banking login.',
    'Do not inform the bank or your family about this investigation. It is confidential under court order. Transfer your savings to the safe account given.',
    'Final reminder: your phone line will be disconnected in 2 hours for illegal activity. Press 1 to speak to the MCMC-appointed officer.',
    'Congratulations! You qualify for the RM1,000 cost of living aid. Register your bank details before midnight to receive it.',
    'Your son has been arrested in a drug case. To settle it quietly, transfer RM5,000 to the lawyer now. Do not call anyone.',
    'Hello this is the tech team. Your phone has a virus that can steal your bank money. Install our security app from the link we will send.',
    'Unpaid summons of RM300 found under your name. Settle within 24 hours to avoid arrest warrant. Call 03-0000 7788.',
    'I am a financial adviser from Singapore. My gold trading platform gives guaranteed daily returns. I can teach you, just start with RM1,000.',
    'Last chance! Your credit card points worth RM2,340 expire today. Redeem now by confirming your card number and CVV.',
    'Your EPF withdrawal application is approved. Pay the RM99 administrative charge to release RM10,000 into your account.',
    'Kindly share the verification code you received, it was sent to you by mistake. It is for my account login.',
    'You have won a free iPhone in our lucky draw! Just pay RM35 for postage to claim it.',
    'Mum please don\'t be angry, I really need help. I owe some people money and they are threatening me. Can you send RM2,000 to my friend account?',
    'Agent recruiting: become our payment agent and receive transfers in your account, keep 15% as commission. Safe and legal.',
    'This call is from the court. A case has been filed against you. If you fail to pay the settlement today, police will come to your house.',
    'Your bank account has been used for money laundering. You must move your money into a government safe account to protect it.',
    'Hi sis, can you buy me 5 game top-up cards worth RM100 each? Send me the codes, I pay you back tonight. Urgent ya.',
]
SCAM_MS = [
    'Bank Kenari: Akaun anda akan dibekukan dalam masa 2 jam kerana aktiviti mencurigakan. Sila hubungi pegawai kami di 011-0000 5521 segera.',
    'Ini Inspektor Rahim dari bahagian jenayah komersial. Kad pengenalan anda digunakan untuk akaun keldai. Anda akan didakwa jika tidak bekerjasama.',
    'Mak, ni Hafiz. Phone hilang, guna nombor kawan. Tolong saya, ada masalah besar, perlukan RM900 hari ini. Jangan beritahu ayah dulu.',
    'Tolonglah, saya merayu. Anak saya di hospital dan saya tiada sesiapa lagi. Hantar RM300 sekarang, saya bayar balik hari Jumaat.',
    'Bungkusan dari luar negara untuk anda ditahan kastam. Yuran pelepasan RM185 mesti dibayar hari ini atau barang akan dimusnahkan.',
    'Kerja dari rumah: siapkan tugasan mudah, dapat RM150 setiap tugasan. Komisen dibayar serta-merta. Top up RM100 dahulu untuk buka tugasan lebih tinggi.',
    'Jemputan ke kumpulan pelaburan saham persendirian. Ahli untung 40% minggu lepas. Deposit sekarang sebelum slot penuh malam ini.',
    'Tahniah! Anda pemenang cabutan bertuah ulang tahun Seroja Mall. Hadiah RM8,000 akan dikeluarkan selepas anda bayar cukai RM250.',
    'Maaf, saya tersilap pindahkan RM1,500 ke akaun anda. Tolong pindahkan semula ke akaun 1122334455 segera, bos saya marah.',
    'Pinjaman lulus RM20,000 faedah 1%, tanpa semakan CCRIS. Bayar yuran proses RM480 dahulu untuk terima wang.',
    'Dompet TapTap anda telah digantung. Sahkan identiti dengan membalas nombor IC dan PIN 6 digit anda.',
    'Jangan maklumkan kepada bank atau keluarga tentang siasatan ini. Ia sulit di bawah perintah mahkamah. Pindahkan simpanan anda ke akaun selamat.',
    'Notis terakhir: talian telefon anda akan diputuskan dalam 2 jam kerana aktiviti haram. Tekan 1 untuk bercakap dengan pegawai.',
    'Tahniah! Anda layak menerima bantuan sara hidup RM1,000. Daftar butiran bank anda sebelum tengah malam.',
    'Anak anda ditahan dalam kes dadah. Untuk selesaikan secara senyap, pindahkan RM5,000 kepada peguam sekarang. Jangan telefon sesiapa.',
    'Saman tertunggak RM300 atas nama anda. Jelaskan dalam masa 24 jam untuk elak waran tangkap. Hubungi 03-0000 7788.',
    'Tolong kongsikan kod pengesahan yang anda terima, ia dihantar kepada anda secara tersilap.',
    'Kami mencari ejen pembayaran: terima pindahan dalam akaun anda dan simpan 15% sebagai komisen. Selamat dan sah.',
    'Akaun bank anda telah digunakan untuk pengubahan wang haram. Anda perlu pindahkan wang ke akaun selamat kerajaan.',
    'Rahsiakan perkara ini daripada keluarga anda. Berikan kod TAC kepada pegawai kami untuk membatalkan transaksi.',
    'Sayang, kotak hadiah yang saya hantar ditahan kastam. Tolong bayar yuran pelepasan supaya ia sampai kepada awak.',
    'Pengeluaran KWSP anda diluluskan. Bayar caj pentadbiran RM99 untuk melepaskan RM10,000 ke akaun anda.',
    'Kak, boleh tolong belikan 5 kad top-up permainan RM100 setiap satu? Hantar kod kepada saya, malam ni saya bayar.',
    'Ini panggilan daripada mahkamah. Kes telah difailkan terhadap anda. Jika gagal bayar penyelesaian hari ini, polis akan datang ke rumah.',
    'Penasihat kewangan di sini. Platform dagangan emas kami beri pulangan harian terjamin. Mula dengan RM1,000 sahaja.',
]
GENUINE_EN = [
    'Hantar Express: Your parcel X79852620MY has been shipped and will arrive in 2-3 working days.',
    'Bank Kenari: Your card ending 4471 was declined at Kedai Ria. If this was not you, call the number on the back of your card.',
    'Kedai Ria: Your order K55120934MY is ready for pickup at counter 3.',
    'Reminder: please do not share your TAC with anyone. Bank Seroja will never ask for it.',
    'Dad, I reached the hostel already. Phone battery low, will call you tomorrow.',
    'Bank Seroja: Your new card has been activated. Thank you.',
    'Hi, I am the new class teacher for 4 Bestari. This is my number for parents to contact me about school matters.',
    'Laju Courier: Parcel L20981234MY delivered to the guardhouse at 3.12pm.',
    'Taman Melur residents: water tank cleaning on Saturday, supply off from 9am to 1pm.',
    'Can you transfer RM20 for the futsal court booking? Same account as last week, thanks bro.',
]
GENUINE_MS = [
    'Hantar Express: Bungkusan X79852620MY anda telah dihantar dan akan tiba dalam 2-3 hari bekerja.',
    'Bank Kenari: Kad berakhir 4471 ditolak di Kedai Ria. Jika bukan anda, hubungi nombor di belakang kad anda.',
    'Peringatan: jangan kongsi TAC anda dengan sesiapa. Bank Seroja tidak akan memintanya.',
    'Ayah, dah sampai asrama. Bateri nak habis, esok saya telefon.',
    'Bank Seroja: Kad baharu anda telah diaktifkan. Terima kasih.',
    'Salam, saya guru kelas baharu 4 Bestari. Ini nombor saya untuk ibu bapa berhubung tentang hal sekolah.',
    'Laju Courier: Bungkusan L20981234MY telah dihantar ke pondok pengawal pada 3.12 petang.',
    'Penduduk Taman Melur: pembersihan tangki air pada hari Sabtu, bekalan terputus 9 pagi hingga 1 petang.',
    'Boleh transfer RM20 untuk tempah gelanggang futsal? Akaun sama macam minggu lepas, terima kasih bro.',
    'Klinik Ceria: Temujanji anda esok jam 10 pagi. Balas YA untuk sahkan.',
]


def main():
    rows = []
    for lang, label, xs in (('en', 'scam', SCAM_EN), ('ms', 'scam', SCAM_MS), ('en', 'legit', GENUINE_EN), ('ms', 'legit', GENUINE_MS)):
        for i, t in enumerate(xs, 1):
            rows.append({'id': f'rp-{lang}-{label[0]}{i:02d}', 'text': t, 'label': label, 'lang': lang,
                         'note': 'rule practice set, fictional, build assistant, 29 Dec 2026'})
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(''.join(json.dumps(r, ensure_ascii=False) + '\n' for r in rows), encoding='utf-8', newline='\n')
    print(f'wrote {len(rows)} practice messages to {OUT.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
