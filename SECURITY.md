# Security Policy

## Configuration

Only `.env.example` belongs in source control. Copy it to `.env` and replace all password and secret placeholders before starting the services. Never commit database credentials, JWT secrets, model API keys, private deployment addresses, private keys, or production connection strings.

Run `npm run check:public` before every public push. If a secret is ever committed, removing the file is not sufficient: revoke or rotate the credential and clean the Git history before publishing.

## Reporting

Do not open a public issue containing an exploitable security report or a live credential. Use the repository owner's private security contact or GitHub private vulnerability reporting when available.
