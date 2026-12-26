import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignInForm } from "@/components/app/sign-in";
import { getCompany, getViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
    await getCompany();
    if (await getViewer()) redirect("/");
    return <SignInForm />;
}
