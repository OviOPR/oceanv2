import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";
import { signup } from "../actions";

export const metadata: Metadata = { title: "Sign up · Ocean Intelligence" };

export default function SignupPage() {
  return <AuthForm mode="signup" action={signup} />;
}
