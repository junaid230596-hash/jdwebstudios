# What is left (all of it needs you)
The software is finished for the scope in ACCEPTANCE.md. To go live, in this order:
1. **Accounts and decisions** (DEPLOYMENT.md, Step 0): domain on Cloudflare; Neon project (the paid plan is advised before real client data, see COST_ESTIMATE.md); API host (Railway or home server); confirm Cloudflare Pages terms for commercial use.
2. **Do the deployment steps** in DEPLOYMENT.md, then run `infrastructure/deployment/verify-live.sh` and the manual pass described there. Send me the output if anything fails.
3. **Backups**: first backup, copy it off the provider, run `verify-restore.sh`; pick an uptime monitor whose current terms allow business use.
4. **Information the site and invoices need**: public email and WhatsApp number, business address and phone, tax name, rate and registration number, invoice number format. Nothing is invented. Have the Privacy Policy and Terms reviewed by a qualified person.
5. **Choices that unlock deferred features**: an email provider (invitations, resets, invoice emails), file storage (receipts, documents, server PDFs), Razorpay for online payment, and whether to require two-factor sign-in for the founder.
6. **Later maintenance**: upgrade Vite, Vitest and React Router to current major versions; pre-render the public pages if search ranking matters; stage-name editing screen; client proposal acceptance.
