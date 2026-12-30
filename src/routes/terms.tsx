import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ContactEmail,
  LegalList,
  LegalPage,
  LegalSection,
  legalHead,
  softwareProvider,
} from "@/components/layout/LegalPage";

export const Route = createFileRoute("/terms")({
  head: () =>
    legalHead("Terms of service", "Terms for using business software made by CUBIXMET LLP."),
  component: TermsPage,
});

function TermsPage() {
  return (
    <LegalPage title="Terms of service">
      <LegalSection title="About these terms">
        <p>
          These terms apply to business management software built and run by {softwareProvider.name},
          including its WhatsApp messaging. By using the software, you accept them. If a business has a
          separate written agreement with us, that agreement comes first where the two differ.
        </p>
      </LegalSection>

      <LegalSection title="Accounts">
        <p>
          The software is for businesses and the people they invite. Keep your password private, use
          your own account, and tell your administrator at once if someone else may have used it. The
          business is responsible for who it invites and what they can see.
        </p>
      </LegalSection>

      <LegalSection title="Your data">
        <p>
          The business owns the data it enters. We use it to provide and support the software, as
          described in our{" "}
          <Link to="/privacy" className="font-medium text-accent underline">
            privacy policy
          </Link>
          . The business must have the right to record the details of its customers, suppliers and
          staff.
        </p>
      </LegalSection>

      <LegalSection title="WhatsApp messaging">
        <p>A business that connects a WhatsApp number must:</p>
        <LegalList
          items={[
            "Own the number or have the right to use it.",
            "Have each customer's agreement before turning on automatic messages for them.",
            "Respect STOP replies and other requests to stop.",
            "Follow WhatsApp's business and commerce policies, and send no spam or misleading messages.",
            "Pay any charges Meta makes for its messages, unless agreed otherwise with us.",
          ]}
        />
        <p>
          Meta decides whether templates, numbers and messages are accepted. We may pause messaging to
          protect the number or to follow Meta&rsquo;s rules.
        </p>
      </LegalSection>

      <LegalSection title="Fair use">
        <p>
          Do not use the software for anything unlawful, try to reach data that is not yours, disrupt
          the service, or upload harmful files. We may suspend access to stop such use.
        </p>
      </LegalSection>

      <LegalSection title="Invoices, tax and accounts">
        <p>
          The software helps prepare invoices, tax figures and accounts from what is entered. The
          business must check them before filing or relying on them. The software is not a substitute
          for advice from an accountant.
        </p>
      </LegalSection>

      <LegalSection title="Availability and responsibility">
        <p>
          We work to keep the software available and correct, but cannot promise it will never be
          interrupted or contain errors. As far as the law allows, we are not responsible for indirect
          losses, or for faults in services we do not run, such as WhatsApp, email or internet access.
        </p>
      </LegalSection>

      <LegalSection title="Ending use">
        <p>
          A business can stop using the software at any time and can ask for its data to be deleted. See{" "}
          <Link to="/data-deletion" className="font-medium text-accent underline">
            data deletion
          </Link>
          .
        </p>
      </LegalSection>

      <LegalSection title="Law, changes and contact">
        <p>
          The laws of India apply to these terms. If they change, we will update this page and its date.
          For questions, write to <ContactEmail />.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
