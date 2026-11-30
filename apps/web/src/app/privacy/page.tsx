import type { Metadata } from "next";
import { Prose } from "@/components/Prose";

export const metadata: Metadata = { title: "Privacy · Ocean Intelligence" };

export default function PrivacyPage() {
  return (
    <Prose
      title="Privacy"
      intro="We collect as little personal data as the site needs to work. There are no ads, analytics or tracking cookies."
    >
      <section>
        <h2>What we store</h2>
        <ul>
          <li>
            <strong>Account (only if you sign up):</strong> your email address, a hashed password
            and your role (member or analyst), stored by our authentication provider (Supabase).
          </li>
          <li>
            <strong>Rate limiting:</strong> to prevent abuse we count requests per visitor. For
            visitors who are not signed in we store a salted one-way hash of the IP address, never
            the address itself, and delete these counters within a day.
          </li>
          <li>
            <strong>Analyst actions:</strong> when an analyst approves or rejects an item, we record
            which account did it and when.
          </li>
          <li>
            <strong>Server logs:</strong> standard technical logs (time, path, status) kept for
            security and debugging. Secrets and credentials are removed from logs.
          </li>
        </ul>
      </section>

      <section>
        <h2>What we do not store</h2>
        <ul>
          <li>Questions you ask the assistant are not saved by us.</li>
          <li>We do not sell or share personal data, and we do not build profiles.</li>
        </ul>
      </section>

      <section>
        <h2>Cookies</h2>
        <p>
          We only use strictly necessary cookies: the sign-in session cookies set when you log in.
          No consent banner is needed because there are no optional cookies.
        </p>
      </section>

      <section>
        <h2>Third parties your use involves</h2>
        <ul>
          <li>
            <strong>Map tiles:</strong> your browser loads the base map from OpenFreeMap
            (OpenStreetMap data), which receives your IP address like any website you load content
            from.
          </li>
          <li>
            <strong>Assistant:</strong> questions are sent to Anthropic&apos;s Claude API to
            generate answers, under Anthropic&apos;s commercial API terms.
          </li>
          <li>
            <strong>Hosting and database:</strong> the site and database are run by our hosting and
            database providers on our behalf.
          </li>
        </ul>
      </section>

      <section>
        <h2>Your rights</h2>
        <p>
          You can ask to see, correct or delete your account data. Until a self-service option
          exists, contact the site operator and we will delete your account and its data.
        </p>
      </section>
    </Prose>
  );
}
