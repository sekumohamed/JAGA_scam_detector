"""TRAINING NOTICES for the English beta (owner's choice, 29 Dec 2026): about 300 genuine-but-risky,
Malaysian-style English notices (bank alerts, TACs that say never share, card blocks, bills, parcels,
payment reminders, safety reminders, e-wallet receipts). All FICTIONAL: invented brands, fake numbers.

They teach the model that a genuine bank-like notice is not a scam: the public data has none. Written by
the build assistant with its own templates and brands, different from the frozen held-out set
(analysis/make_heldout_beta.py). Marked synthetic, label legit, hard_negative true.

  python -I -X utf8 analysis/make_notices.py     writes data/synthetic/beta_train_notices.jsonl
"""
import json
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'data' / 'synthetic' / 'beta_train_notices.jsonl'
GEN = 'build-assistant, analysis/make_notices.py (training templates, 29 Dec 2026)'

BANKS = ['Bank Seroja', 'Bank Kenari', 'Bank Merbah', 'Teratai Bank', 'Bank Cendana', 'Kemboja Islamic Bank']
WALLETS = ['TapTap Wallet', 'RinggitGo', 'Dompet Kita']
COURIERS = ['Hantar Express', 'Laju Courier', 'Kotak Logistik']
UTILS = ['Elektrik Utama', 'Air Jernih', 'Telco Merpati', 'Gentian Net']
SHOPS = ['Pasar Raya Damai', 'Kedai Kopi Ah Seng', 'Stesen Minyak Bintang', 'Restoran Nasi Kandar Bestari', 'Kedai Buku Ilmu',
         'Klinik Gigi Ceria', 'Hardware Sinar', 'Bakery Manis']
PEOPLE = ['ALI BIN ABU', 'TAN MEI HUA', 'SITI NUR AISYAH', 'R. KUMARAN', 'WONG KAH LOK', 'NURUL IZZAH']
MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']


def amt(r):
    return f'RM{r.choice([5, 9, 18, 27, 64, 88, 150, 230, 312, 560, 875, 1340, 3000])}.{r.choice(["00", "20", "45", "80"])}'


def d(r):
    return f'{r.randint(1, 28):02d}/{r.randint(1, 12):02d}'


def day(r):
    return f'{r.randint(1, 28)} {r.choice(MONTHS)}'


def t(r):
    return f'{r.randint(0, 23):02d}:{r.randint(0, 59):02d}'


def acc(r):
    return str(r.randint(1000, 9999))


def code(r):
    return str(r.randint(100000, 999999))


def ph(r):
    return r.choice([f'03-0000 {r.randint(1000, 9999)}', f'1-300-00-{r.randint(1000, 9999)}', f'1-800-00-{r.randint(1000, 9999)}'])


def no(r):
    return f'{r.choice("HLKXZ")}{r.randint(10000000, 99999999)}MY'


T = [
    # bank alerts
    lambda r: f'{r.choice(BANKS)}: Debit {amt(r)} from savings a/c xx{acc(r)} ({d(r)} {t(r)}). Did not authorise it? Contact us at {ph(r)} or any branch.',
    lambda r: f'{r.choice(BANKS)}: {amt(r)} has been credited to your account ending {acc(r)} on {d(r)} at {t(r)}.',
    lambda r: f'{r.choice(BANKS)}: Card ending {acc(r)} used for {amt(r)} at {r.choice(SHOPS).upper()} on {d(r)} {t(r)}. Call the number on your card if this was not you.',
    lambda r: f'{r.choice(BANKS)}: DuitNow transfer of {amt(r)} to {r.choice(PEOPLE)} successful. Ref no {code(r)}.',
    lambda r: f'{r.choice(BANKS)}: Salary of {amt(r)} credited to a/c ending {acc(r)}. Available balance {amt(r)}.',
    lambda r: f'{r.choice(BANKS)}: Auto-debit of {amt(r)} for {r.choice(UTILS)} was successful on {d(r)}.',
    lambda r: f'{r.choice(BANKS)}: Your account ending {acc(r)} balance is below RM50.00. Please top up to avoid a service charge.',
    lambda r: f'{r.choice(BANKS)}: Cash withdrawal of {amt(r)} at ATM {r.choice(["Jalan Ampang", "Bangsar", "Seremban 2", "Kota Bharu", "Butterworth"])} on {d(r)} {t(r)}.',
    # TAC / OTP
    lambda r: f'{r.choice(BANKS)}: Transfer {amt(r)} to {r.choice(PEOPLE)} - TAC {code(r)}. Only key in this TAC yourself; nobody from the bank will ask for it.',
    lambda r: f'{r.choice(BANKS)}: {code(r)} is your TAC to log in on a new device. If you did not request this, do not share it and call {ph(r)}.',
    lambda r: f'RM0.00 {r.choice(BANKS)}: TAC {code(r)} for card activation. Valid for 3 min. Do NOT reveal this TAC to anyone.',
    lambda r: f'{r.choice(WALLETS)}: {code(r)} is your OTP. We will never call or message you to ask for it.',
    lambda r: f'{r.choice(BANKS)}: Secure2u approval requested for {amt(r)} to {r.choice(PEOPLE)}. Open your app to approve or reject. Reject if this was not you.',
    # card / account security (genuine)
    lambda r: f'{r.choice(BANKS)}: PIN entered wrongly too many times; card ending {acc(r)} is now locked. Please bring your card and IC to a branch.',
    lambda r: f'{r.choice(BANKS)}: We noticed a login from a new device on {d(r)} at {t(r)}. If this was you, no action is needed. If not, call {ph(r)}.',
    lambda r: f'{r.choice(BANKS)}: Your card ending {acc(r)} has expired. Your replacement card will be sent to your registered address.',
    lambda r: f'{r.choice(BANKS)}: Your online banking ID has been locked after several failed attempts. Please reset it in the official app or at a branch.',
    lambda r: f'{r.choice(BANKS)}: Your mobile number was updated on {d(r)}. If you did not make this change, visit the nearest branch immediately.',
    lambda r: f'{r.choice(BANKS)} security tip: keep your app updated and lock your phone with a PIN. Report lost cards at {ph(r)}.',
    # bills
    lambda r: f'{r.choice(UTILS)}: Your bill of {amt(r)} is due on {day(r)}. Pay via your banking app or at any of our counters.',
    lambda r: f'{r.choice(UTILS)} e-bill: amount {amt(r)}, payment by {day(r)}. Ways to pay: online banking, counters, auto-debit.',
    lambda r: f'{r.choice(UTILS)}: Payment of {amt(r)} received for account {acc(r)}{acc(r)}. Thank you.',
    lambda r: f'{r.choice(UTILS)}: Your account is overdue by {amt(r)}. Kindly pay by {day(r)} to avoid disconnection. Ignore if already paid.',
    lambda r: f'{r.choice(UTILS)}: Scheduled upgrade works on {day(r)}; service in your area may be slow from midnight to 6am.',
    lambda r: f'{r.choice(UTILS)}: Your monthly plan renews on {day(r)}. {amt(r)} will be charged to your bill.',
    # parcels
    lambda r: f'{r.choice(COURIERS)}: Your parcel {no(r)} has been shipped and will arrive in 2-3 working days.',
    lambda r: f'{r.choice(COURIERS)}: Parcel {no(r)} is out for delivery today. Our rider will call you on arrival.',
    lambda r: f'{r.choice(COURIERS)}: Parcel {no(r)} delivered on {d(r)} at {t(r)}. Received by: guard.',
    lambda r: f'{r.choice(COURIERS)}: Delivery of {no(r)} failed, recipient not available. We will attempt again on the next working day.',
    lambda r: f'{r.choice(COURIERS)}: Your parcel {no(r)} is ready for collection at our {r.choice(["Shah Alam", "Johor Bahru", "Kuching", "Ipoh"])} branch. Bring your IC.',
    lambda r: f'{r.choice(COURIERS)}: COD parcel {no(r)} of {amt(r)} arriving today. Please prepare exact cash for the rider.',
    # payment reminders
    lambda r: f'{r.choice(BANKS)}: Your personal loan instalment of {amt(r)} is due on {day(r)}. Please make payment through our app or branch.',
    lambda r: f'{r.choice(BANKS)}: Credit card statement ready. Minimum payment {amt(r)}, due {day(r)}.',
    lambda r: f'Takaful Seri: Your policy premium of {amt(r)} is due on {day(r)}. Pay through your agent or our official app.',
    lambda r: f'Reminder from Taman Indah Residents Association: monthly security fee {amt(r)} due {day(r)}. Thank you.',
    lambda r: f'Sekolah Kebangsaan Bukit Hijau: PIBG fee of {amt(r)} can be paid at the school office until {day(r)}.',
    # safety reminders
    lambda r: f'Balai Polis {r.choice(["Sentul", "Klang", "Bayan Lepas", "Melaka Tengah"])}: Community notice. Genuine officers do not settle cases by phone or ask for bank details. Visit the station if unsure.',
    lambda r: f'{r.choice(BANKS)}: Beware of scam calls claiming to be from the police or court. We will never ask you to move money to a safe account.',
    lambda r: 'Public notice: if you receive a suspicious call asking for money, stop, check with family, and call the National Scam Response Centre.',
    lambda r: f'{r.choice(WALLETS)}: Scam alert. Do not share your PIN or OTP with anyone claiming to be our staff.',
    # e-wallet receipts
    lambda r: f'{r.choice(WALLETS)}: You paid {amt(r)} to {r.choice(SHOPS)}. Remaining balance {amt(r)}.',
    lambda r: f'{r.choice(WALLETS)}: Top up of {amt(r)} from {r.choice(BANKS)} successful.',
    lambda r: f'{r.choice(WALLETS)}: You received {amt(r)} from {r.choice(PEOPLE).title()}.',
    lambda r: f'{r.choice(WALLETS)}: Cashback of {amt(r)} credited for your purchase at {r.choice(SHOPS)}.',
    # other genuine
    lambda r: f'{r.choice(BANKS)}: Year-end promo, earn {r.choice([2, 5, 8])}% cashback on groceries with your debit card until {day(r)}. T&C apply, see our branches.',
    lambda r: f'{r.choice(SHOPS)}: Thank you for shopping with us. Your receipt no. {code(r)}, total {amt(r)}.',
    lambda r: f'Klinik Kesihatan Desa: Your appointment is on {day(r)} at {r.randint(8, 11)}am. Please bring your IC and appointment card.',
    lambda r: f'JPJ Contoh: Your road tax will expire on {day(r)}. Renew at any counter or through the official portal.',
]


def main():
    r = random.Random(1229)
    out, seen, tries = [], set(), 0
    while len(out) < 300:
        i = tries % len(T)
        tries += 1
        text = T[i](r)
        if text in seen:
            if tries > 30000:
                break
            continue
        seen.add(text)
        out.append({'id': f'bn-{len(out) + 1:03d}', 'family_id': f'bn-t{i:02d}', 'text': text, 'label': 'legit', 'risk': 'INSUFFICIENT',
                    'hard_negative': True, 'lang': 'en', 'capture_state': 'NEW',
                    'provenance': {'kind': 'synthetic', 'generator': GEN}, 'fictional': True})
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(''.join(json.dumps(i, ensure_ascii=False) + '\n' for i in out), encoding='utf-8', newline='\n')
    print(f'wrote {len(out)} notices from {len(T)} templates to {OUT.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
