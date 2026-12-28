/** One plain next step for each playbook id in the rules file (the id itself is never shown). */
export const PLAYBOOK_STEP: Record<string, string> = {
  'authority-impersonation': 'Police, courts and officials never ask for money or bank details by message. Call the office on its official number.',
  'bank-phishing': 'Do not log in from a link in a message. Open your bank app yourself or call the number on your card.',
  'callback-scam': 'Do not call the number in the message. Use a number you already know.',
  'family-emergency-from-a-new-number': 'Call the family member on their old number before you send anything.',
  'investment-scam': 'Guaranteed high returns are a warning sign. Check the company with the regulator before you invest.',
  'isolation': 'Talk to someone you trust before you act, even if the message says to keep it secret.',
  'job-task-scam': 'Real jobs never ask you to pay or top up to get paid.',
  'malicious-app': 'Do not install apps or files sent in a message. Use the official app store only.',
  'otp-theft': 'Never share a one-time code (OTP) with anyone, even someone who says they are from the bank.',
  'parcel-scam': 'Check the parcel on the courier\'s own app or website, not through the link.',
  'payment-pressure': 'Take your time. Real organisations do not demand payment within minutes.',
  'phishing-link': 'Do not open the link. Go to the website by typing its address yourself.',
  'prize-scam': 'You cannot win a prize you never entered. Do not pay any fee to claim it.',
  'safe-account': 'No bank or official will ever ask you to move money to a "safe account".',
}
