import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ContactEmail,
  LegalList,
  LegalPage,
  LegalSection,
  legalHead,
} from "@/components/layout/LegalPage";

export const Route = createFileRoute("/data-deletion")({
  head: () =>
    legalHead(
      "Data deletion",
      "How to ask for your data to be deleted from software made by CUBIXMET LLP.",
    ),
  component: DataDeletionPage,
});

function DataDeletionPage() {
  return (
    <LegalPage title="Data deletion">
      <LegalSection title="How to ask">
        <p>
          Email <ContactEmail /> with the subject <strong>Delete my data</strong>. Please include:
        </p>
        <LegalList
          items={[
            "Your name.",
            "The phone number or email address the data is linked to.",
            "The business you dealt with.",
            "Whether you want everything deleted or only certain data, such as WhatsApp messages.",
          ]}
        />
        <p>Do not send passwords, card numbers or identity documents.</p>
      </LegalSection>

      <LegalSection title="What happens next">
        <p>
          We check that the request comes from you and, where the data belongs to a business, pass it to
          that business. Once the request is confirmed, we delete the data within 30 days and tell you
          when it is done.
        </p>
      </LegalSection>

      <LegalSection title="What may be kept">
        <p>
          Invoices, payments and accounting records are kept for the period required by law. We also
          keep a note of phone numbers that replied STOP, so that they are not messaged again.
        </p>
      </LegalSection>

      <LegalSection title="If you only want messages to stop">
        <p>
          Reply <strong>STOP</strong> to any WhatsApp message from the business. You do not need to
          delete your data.
        </p>
      </LegalSection>

      <LegalSection title="If you are a business using WhatsApp with our software">
        <p>
          You can disconnect our app, Cubixmet, in your Meta business settings at any time. Then email
          us from your business address to have the WhatsApp data and access key removed from our
          software. Read more in the{" "}
          <Link to="/privacy" className="font-medium text-accent underline">
            privacy policy
          </Link>
          .
        </p>
      </LegalSection>
    </LegalPage>
  );
}
