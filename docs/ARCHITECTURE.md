# Architecture (Milestone 1)
Modular monolith: one Express API will serve the website, JD Central admin and client portal; each frontend is a separate Vite app so it can deploy on its own hostname. Admin and portal apps are added in their milestones, not before. Blinxot will be a separate product with its own database and a restricted reporting interface.
Why npm workspaces: one package manager, no extra tools to learn.
Why Express: simple, well known, easy for one founder to maintain.
Costs now: Rs 0 (local only). Hosting, domain and DB costs are documented in Milestone 8.

## Deployment shape (Milestone 8)
Browser -> three static front ends on Cloudflare Pages (website, JD Central, client portal) -> one API (`api.` hostname, Railway or a home server behind a Cloudflare Tunnel) -> one PostgreSQL database (Neon). The front ends call the API directly (`VITE_API_URL`), so cookies belong to the API host and are SameSite=Strict; this works because all hostnames share the same registrable domain. The public website is allowed to call only the contact form and public product list. Blinxot, when it exists, stays a separate application with its own database and talks to JD Central only through the key-protected, aggregate-only reporting endpoint. See DEPLOYMENT.md for the steps and COST_ESTIMATE.md for the costs.
Why a modular monolith still holds: one small API serves three apps; a separate server per hostname would add cost and work with no benefit at this size.
