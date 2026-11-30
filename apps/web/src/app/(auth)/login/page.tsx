import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";
import { login } from "../actions";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage() {
  return <AuthForm mode="login" action={login} />;
}
