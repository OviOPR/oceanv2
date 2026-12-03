import type { Metadata } from "next";
import { Prose } from "@/components/Prose";

export const metadata: Metadata = { title: "Methodology" };

export default function MethodologyPage() {
  return (
    <Prose
      title="Methodology"
      intro="Every item on this site carries its source, the date it was retrieved, a confidence score and a verification status. This page explains how those are set."
    >
      <section>
        <h2>Verification status</h2>
        <table>
          <thead>
            <tr>
              <th>Status</th>
              <th>Meaning</th>
              <th>Public?</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Unverified</td>
              <td>
                Found by an automated agent from a single source, or not yet corroborated. Waiting
                for review.
              </td>
              <td>
                Yes, faded on the map and labelled &ldquo;may be noise&rdquo;. Not counted in
                totals.
              </td>
            </tr>
            <tr>
              <td>Corroborated</td>
              <td>Reported by at least two independent sources that meet the rules below.</td>
              <td>Yes</td>
            </tr>
            <tr>
              <td>Confirmed</td>
              <td>
                From an authoritative published dataset (WDPA, OBIS, Global Fishing Watch,
                Copernicus Marine), or approved by an analyst after review.
              </td>
              <td>Yes</td>
            </tr>
          </tbody>
        </table>
        <p>Rejected items are hidden from everyone except analysts.</p>
      </section>

      <section>
        <h2>Confidence (0–100%)</h2>
        <p>Confidence is computed by fixed rules, never by an AI model.</p>
        <ul>
          <li>
            Reference datasets: WDPA 95%, Copernicus Marine 90%, OBIS and Global Fishing Watch 80%.
          </li>
          <li>
            Agent findings start at 30% and gain 15 points for each additional independent source
            (up to three), 10 for photo or video evidence (waste) and 15 for an official source.
          </li>
          <li>Anything resting on a single source is capped at 50%. The maximum is 95%.</li>
        </ul>
      </section>

      <section>
        <h2>Independent sources</h2>
        <ul>
          <li>
            Sources count as independent when they come from different publishers or accounts.
          </li>
          <li>
            Copies of the same story (near-identical wording, detected automatically) are listed but
            not counted twice.
          </li>
          <li>
            <strong>Waste hotspots:</strong> reports of the same waste type within 10 km and 7 days
            are merged; two or more independent sources make a hotspot corroborated.
          </li>
          <li>
            <strong>Maritime incidents:</strong> reports about the same vessel, or within 30 km and
            3 days, are merged. Corroboration needs two independent <em>credible</em> publishers
            (official bodies, news agencies, maritime trade press). Social media posts can add
            sources but never corroborate on their own.
          </li>
        </ul>
      </section>

      <section>
        <h2>Ecological impact estimates</h2>
        <p>
          Impact figures for maritime incidents are <strong>estimates</strong> from a rule-based
          method: distance to the nearest protected area and counts of protected areas, species
          records and fishing effort within 25 km (geographic queries over our data), a qualitative
          hazard class for the cargo, and a spill volume only when a source states one. Missing data
          is shown as missing, not as zero. The AI model only writes the text; every number in it is
          checked against these facts.
        </p>
      </section>

      <section>
        <h2>The assistant</h2>
        <p>
          The assistant answers only from our data through a fixed set of database queries, cites
          every claim with its source, and says &ldquo;The dataset does not cover this&rdquo; when
          the data has no answer. It only sees data your account may see.
        </p>
      </section>

      <section>
        <h2>Known limitations</h2>
        <ul>
          <li>Species observations are a sample of OBIS records since 2015, not a full census.</li>
          <li>
            Positions from news are geocoded from place names and may be several kilometres off.
          </li>
          <li>
            News is read from headlines and summaries; we do not scrape publishers&apos; websites.
          </li>
          <li>Coverage is currently the Black Sea and the Mediterranean.</li>
        </ul>
      </section>
    </Prose>
  );
}
