# Steps for you (the only manual parts)

Everything else is automatic. Do these in any order; skip any marked optional. When done, either paste the values into `~/crm-learn-server/config.env` on the laptop yourself, or send them to Claude.

## 1. Install (once, on the Zorin laptop) · 2 minutes
Open Terminal on the laptop and run:
```bash
git clone https://github.com/deveshusg/crm-learning-app.git ~/crm-learning-app-setup
bash ~/crm-learning-app-setup/server/install.sh
```
It asks for your laptop password once. After that it runs in the background every day at 06:00 and after every reboot.

## 2. GitHub token · needed to publish · 3 minutes
github.com → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token
- Repository access: **Only select repositories → crm-learning-app**
- Permissions: **Contents → Read and write**
- Expiry: the longest offered (set a reminder to renew)
Paste it as `GITHUB_TOKEN=` in `config.env`.

## 3. Gemini API key · optional, better summaries · 2 minutes
aistudio.google.com → **Get API key** → Create API key. No billing needed.
Paste as `GEMINI_API_KEY=`. (Free-tier prompts may be used by Google to improve its products; the pipeline only sends public regulator text.)

## 4. Groq key · optional backup · 2 minutes
console.groq.com → API Keys → Create. Paste as `GROQ_API_KEY=`.

## 5. FRED key · optional, US data charts · 2 minutes
fred.stlouisfed.org → My Account → API Keys → Request. Paste as `FRED_API_KEY=`.

## 6. Phone alerts · optional · 2 minutes
Install the **ntfy** app on your phone, subscribe to a long random topic name (e.g. `crm-learn-7f3k2q9`), and paste the same name as `NTFY_TOPIC=`. You'll get "3 new regulatory updates" or "server failed: …".

## 7. Keep the laptop plugged in
The installer already stops it sleeping and ignores the lid. Leave it on power and Wi-Fi.

## Checking on it
```bash
systemctl --user list-timers crm-learn.timer     # next run time
tail -n 30 ~/crm-learn-server/logs/$(date +%F).log
systemctl --user start crm-learn.service          # run now
```
