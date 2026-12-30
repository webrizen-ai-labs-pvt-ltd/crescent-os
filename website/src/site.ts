export const REPO = "https://github.com/webrizen-ai-labs-pvt-ltd/crescent-os";
export const GUIDE = `${REPO}#readme`;
/** Copies the code, asks for a setup code and adds a database. */
export const DEPLOY = `https://vercel.com/new/clone?${new URLSearchParams({
    "repository-url": REPO, "project-name": "crescent-os", "repository-name": "crescent-os", env: "SETUP_TOKEN",
    envDescription: "Choose a setup code of at least 16 characters and keep it safe. You type it once to claim your installation.",
    envLink: `${REPO}#deploy-on-vercel`, products: JSON.stringify([{ type: "integration", group: "postgres" }]),
})}`;
export const COMPANY = "Webrizen AI Labs Private Limited";
export const CONTACT = "https://webrizen.com/contact";
