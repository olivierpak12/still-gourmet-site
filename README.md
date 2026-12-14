# Still Gourmet website

Static site (`index.html`, `css/`, `js/`, `images/`) with a [Convex](https://convex.dev) backend in `convex/` for the live menu, online orders, contact messages and newsletter sign-ups.

- `index.html`: public website
- `admin.html`: admin dashboard (orders, menu, messages, subscribers). Sign-in uses the `ADMIN_USERNAME` and `ADMIN_PASSWORD` Convex environment variables
- `js/config.js`: the Convex URL the website connects to

## Run locally

```bash
npm install          # also copies the Convex browser client to js/vendor/convex.js
npx convex dev       # runs the backend and pushes changes in convex/
python -m http.server 5500   # in a second terminal, then open http://127.0.0.1:5500
```

## Move to a Convex cloud account (free)

1. `npx convex login` opens your browser to sign in or create an account.
2. `npx convex dev` links this folder to a new cloud project. Choose to create a new project when asked.
3. Copy `CONVEX_URL` from `.env.local` into `js/config.js` (`convexUrl`).
4. Load the menu and set the admin login on the new deployment:
   ```bash
   npx convex run menu:seed
   npx convex env set ADMIN_USERNAME "admin"
   npx convex env set ADMIN_PASSWORD "choose-a-long-secret"
   ```
5. For the live website: `npx convex deploy`, then run the same two commands with `--prod`
   and put the **production** URL in `js/config.js` before uploading the site.

If the backend can't be reached, the website still works: the menu shows the built-in dishes
and the order form is replaced by a WhatsApp button.
