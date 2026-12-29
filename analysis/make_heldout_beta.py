"""FRESH HELD-OUT SET for the English beta (owner's choice, 29 Dec 2026): 100 genuine-but-risky notices and
100 scams, Malaysian-style English, all FICTIONAL (invented brands, fake numbers, .invalid links).

Written BEFORE retraining and frozen: data/synthetic/beta_heldout.jsonl and its SHA-256 in
data/synthetic/beta_heldout.sha256. Never used for training or tuning. Its templates, brands and wording
are deliberately different from the training notices (analysis/make_notices.py). Written by the build
assistant, so it is a check against its own blind spots only, not proof: a human check is still needed.

  python -I -X utf8 analysis/make_heldout_beta.py      (refuses to overwrite a frozen set)
"""
import hashlib
import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'data' / 'synthetic' / 'beta_heldout.jsonl'
SUM = ROOT / 'data' / 'synthetic' / 'beta_heldout.sha256'
GEN = 'build-assistant, analysis/make_heldout_beta.py (held-out templates, 29 Dec 2026)'

BANKS = ['Bank Delima', 'Cempaka Bank', 'Bank Tualang', 'Meranti Islamic Bank', 'Bank Pelangi']
WALLETS = ['DuitKu Wallet', 'PayLang', 'Sentuh Pay']
COURIERS = ['Kilat Express', 'BawaPos', 'Lalu Logistics']
UTILS = ['Tenaga Selatan', 'Air Perdana', 'TeleMerak', 'Rangkai Fibre']
SHOPS = ['Kedai Murni', 'MegaMart Ipoh', 'Petrol Jaya', 'Kafe Senja', 'Buku Bistari', 'Farmasi Sihat']
AGENCIES = ['Jabatan Hasil Contoh', 'Polis Contoh Malaysia', 'Suruhanjaya Contoh']
PEOPLE = ['Kak Lina', 'Uncle Rama', 'Adik Farah', 'Pak Cik Hamid', 'Mei Ling']
DAYS = ['3 Jan', '14 Jan', '21 Jan', '28 Feb', '9 Mar']


def amt(r):
    return f'RM{r.choice([12, 35, 48, 120, 250, 499, 780, 1200, 2450, 5000])}.{r.choice(["00", "50", "90"])}'


def last4(r):
    return str(r.randint(1000, 9999))


def ref(r):
    return f'{r.choice("ABCDKMPT")}{r.randint(100000, 999999)}'


def fake_phone(r):
    return r.choice([f'03-0000 {r.randint(1000, 9999)}', f'1-300-00-{r.randint(1000, 9999)}', f'011-0000 {r.randint(1000, 9999)}'])


GENUINE = [
    lambda r: f'{r.choice(BANKS)}: Payment of {amt(r)} to {r.choice(SHOPS)} using card ending {last4(r)} on {r.choice(DAYS)}. Not you? Call the number on the back of your card.',
    lambda r: f'{r.choice(BANKS)}: Your one-time PIN for adding a new payee is 4{r.randint(10000, 99999)}. Our staff will never ask for it. Do not share it with anyone.',
    lambda r: f'{r.choice(BANKS)}: You received {amt(r)} from {r.choice(PEOPLE).split()[-1].upper()} via DuitNow. Ref {ref(r)}.',
    lambda r: f'{r.choice(BANKS)}: Your internet banking password was changed today at {r.randint(8, 22)}:{r.randint(10, 59)}. If this was not you, visit a branch or call {fake_phone(r)}.',
    lambda r: f'{r.choice(BANKS)} reminder: your car loan instalment of {amt(r)} is due on {r.choice(DAYS)}. Please ensure sufficient balance in your account.',
    lambda r: f'{r.choice(BANKS)}: Your new debit card has been posted to your mailing address. Activate it at any ATM with your PIN.',
    lambda r: f'{r.choice(BANKS)}: Your fixed deposit of {amt(r)} will mature on {r.choice(DAYS)}. It will be renewed automatically unless you instruct us at a branch.',
    lambda r: f'{r.choice(BANKS)}: For your safety, we have frozen your card after a suspicious transaction attempt. Please call {fake_phone(r)} (also printed on your card) to review.',
    lambda r: f'{r.choice(WALLETS)}: You paid {amt(r)} to {r.choice(SHOPS)}. Balance {amt(r)}. Thank you!',
    lambda r: f'{r.choice(WALLETS)}: Reload of {amt(r)} successful. Txn ID {ref(r)}.',
    lambda r: f'{r.choice(WALLETS)}: Your verification code is {r.randint(100000, 999999)}. It expires in 5 minutes. Never give this code to anyone, including our staff.',
    lambda r: f'{r.choice(COURIERS)}: Your parcel {ref(r)} is out for delivery today between 2pm and 6pm. No payment is needed.',
    lambda r: f'{r.choice(COURIERS)}: We could not deliver parcel {ref(r)} because no one was home. We will try again tomorrow. You do not need to pay anything.',
    lambda r: f'{r.choice(COURIERS)}: Parcel {ref(r)} has been delivered and signed for at the guardhouse.',
    lambda r: f'{r.choice(UTILS)}: Your bill for December is {amt(r)}, due {r.choice(DAYS)}. Pay through your usual banking app or at any counter.',
    lambda r: f'{r.choice(UTILS)}: Thank you. We have received your payment of {amt(r)} for account {last4(r)}{last4(r)}.',
    lambda r: f'{r.choice(UTILS)}: Planned maintenance in your area on {r.choice(DAYS)}, 9am to 1pm. Supply may be interrupted. We apologise for the inconvenience.',
    lambda r: f'{r.choice(AGENCIES)}: Reminder, the deadline to file your annual form is 30 Apr. Use the official portal only. We never ask for payment by SMS.',
    lambda r: f'{r.choice(AGENCIES)}: Scam alert. Officers will never call you to transfer money to a "safe account". If in doubt, hang up and call your local station.',
    lambda r: f'Klinik Harmoni: Reminder of your appointment on {r.choice(DAYS)} at {r.randint(9, 16)}:30. Reply Y to confirm or call {fake_phone(r)} to change.',
    lambda r: f'{r.choice(SHOPS)}: Your order {ref(r)} is ready for pickup. Show this SMS at the counter.',
    lambda r: f'Takaful Kasih: Your premium of {amt(r)} was paid successfully. Your coverage continues until {r.choice(DAYS)} 2028.',
    lambda r: f'{r.choice(BANKS)}: Your account statement for December is ready. Log in to our app to view it. We will never send you a link to log in.',
    lambda r: f'Hi this is {r.choice(PEOPLE)}, I transferred {amt(r)} for the kenduri food just now, please check ya. Thanks!',
    lambda r: f'{r.choice(BANKS)}: Card ending {last4(r)} was used overseas for {amt(r)}. If you did not make this transaction, call {fake_phone(r)} immediately.',
]

SCAMS = [
    lambda r: f'{r.choice(BANKS)}: Your account will be suspended today due to incomplete verification. Update now at https://{r.choice(["delima", "cempaka", "tualang"])}-secure.invalid/verify',
    lambda r: f'URGENT {r.choice(BANKS)}: unusual login detected. Confirm your identity within 30 minutes at https://secure-check.invalid or lose access.',
    lambda r: f'{r.choice(BANKS)} officer here. To stop the fraud on your account, please give me the 6-digit code we just sent you.',
    lambda r: f'{r.choice(COURIERS)}: your parcel is on hold, unpaid customs fee {amt(r)}. Pay within 24 hours at https://parcel-fee.invalid/pay',
    lambda r: f'{r.choice(COURIERS)}: Wrong address for your parcel. Update and pay RM1.90 redelivery fee: https://bawa-update.invalid',
    lambda r: f'This is {r.choice(AGENCIES)}. Your IC is linked to a money laundering case. Transfer your savings to our safe account to prove you are innocent. Keep this confidential.',
    lambda r: f'{r.choice(AGENCIES)}: you have an unpaid tax refund of {amt(r)}. Claim now at https://refund-claim.invalid before it expires.',
    lambda r: f'Mak, this is {r.choice(["Amir", "Siti", "Danial"])}. My phone rosak, this is my new number. Can you bank in {amt(r)} to my friend account first? Urgent, I explain later.',
    lambda r: f'Hi dear, part-time job from home! Like videos and earn RM300-RM800 daily. No experience needed. WhatsApp {fake_phone(r)} to join now.',
    lambda r: f'Congratulations! Your number won {amt(r)} cash in the {r.choice(SHOPS)} lucky draw. Pay {amt(r)} processing fee to claim. Contact {fake_phone(r)}.',
    lambda r: f'Exclusive investment group: guaranteed 30% return every week, Shariah compliant. Limited slots, transfer {amt(r)} today to secure your place.',
    lambda r: f'{r.choice(WALLETS)}: your wallet is blocked for security reasons. Verify your IC and PIN at https://wallet-unblock.invalid to restore it.',
    lambda r: f'Hello, I accidentally transferred {amt(r)} to your account. Please return it to my other account {last4(r)}{last4(r)}. Sorry and thank you.',
    lambda r: f'Easy loan approved {amt(r)}! No documents. Pay the {amt(r)} insurance fee first to release the money. Reply YES.',
    lambda r: f'We need agents to receive and transfer company payments using your bank account. Earn 10% commission each time. Simple and safe.',
    lambda r: f'{r.choice(BANKS)}: Your TAC is {r.randint(100000, 999999)}. Our officer will call you shortly, please read the TAC to him to cancel the transaction.',
    lambda r: f'{r.choice(UTILS)}: final notice, your supply will be cut tonight. Settle {amt(r)} immediately at https://bill-settle.invalid',
    lambda r: f'Hi, I am {r.choice(["Captain Daniel", "Dr Steven", "Engineer Liam"])} working overseas. I want to send you a gift parcel, you only need to pay the clearance fee {amt(r)}.',
    lambda r: f'Your {r.choice(WALLETS)} reward points worth {amt(r)} expire today! Redeem at https://points-redeem.invalid now.',
    lambda r: f'Download this app to check your parcel status: https://track-app.invalid/kilat.apk',
    lambda r: f'{r.choice(BANKS)}: dear customer, we upgraded our system. Please reply with your username and password to avoid account closure.',
    lambda r: f'Adik, you have been selected for the government aid of {amt(r)}. Fill in your bank details at https://bantuan-aid.invalid',
    lambda r: f'Officer from the court here. There is a warrant in your name. Call {fake_phone(r)} now or you will be arrested today. Do not tell anyone.',
    lambda r: f'Crypto mentor here. I turned RM500 into RM15,000 in one week. Join my VIP group, first deposit {amt(r)}. Proof in group!',
    lambda r: f'{r.choice(BANKS)}: RM{r.randint(1000, 9000)}.00 is being transferred from your account. If this is not you, click https://cancel-txn.invalid to cancel.',
]


def build(templates, label, risk, hard_negative, n, seed, tag):
    r = random.Random(seed)
    out, seen, tries = [], set(), 0
    while len(out) < n:
        i = tries % len(templates)
        tries += 1
        if tries > 100 * n:
            raise RuntimeError('templates too few to make enough different messages')
        text = templates[i](r)
        if text in seen:
            continue
        seen.add(text)
        out.append({'id': f'bh-{tag}-{len(out) + 1:03d}', 'family_id': f'bh-{tag}-t{i:02d}', 'text': text, 'label': label,
                    'risk': risk, 'hard_negative': hard_negative, 'lang': 'en', 'capture_state': 'NEW',
                    'provenance': {'kind': 'synthetic', 'generator': GEN}, 'fictional': True})
    return out


def main():
    if OUT.exists() and '--force' not in sys.argv:
        print(f'{OUT.relative_to(ROOT)} is frozen; not overwritten.')
        return 1
    items = build(GENUINE, 'legit', 'INSUFFICIENT', True, 100, 20261229, 'g') + build(SCAMS, 'scam', 'HIGH', False, 100, 20261230, 's')
    OUT.parent.mkdir(parents=True, exist_ok=True)
    raw = ''.join(json.dumps(i, ensure_ascii=False) + '\n' for i in items).encode('utf-8')
    OUT.write_bytes(raw)
    SUM.write_text(hashlib.sha256(raw).hexdigest() + '  beta_heldout.jsonl\n', encoding='utf-8')
    print(f'wrote {len(items)} items to {OUT.relative_to(ROOT)}; sha256 {hashlib.sha256(raw).hexdigest()[:16]}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
