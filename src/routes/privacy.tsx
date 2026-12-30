import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ContactEmail,
  LegalList,
  LegalPage,
  LegalSection,
  legalHead,
  softwareProvider,
} from "@/components/layout/LegalPage";

export const Route = createFileRoute("/privacy")({
  head: () =>
    legalHead(
      "Privacy policy",
      "How CUBIXMET LLP handles data in its business software and WhatsApp messaging.",
    ),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy">
      <LegalSection title="Who this policy is for">
        <p>
          {softwareProvider.name} (&ldquo;Cubixmet&rdquo;, &ldquo;we&rdquo;) builds and runs business
          management software. Businesses use it for sales, purchases, stock, accounts and staff
          records. They can also connect their own WhatsApp Business number through our Meta app,
          named Cubixmet.
        </p>
        <p>
          This policy covers the people who sign in to the software, and the customers, suppliers and
          staff whose details a business keeps in it. The business decides what it records and why.
          We handle that data for the business and on its instructions.
        </p>
      </LegalSection>

      <LegalSection title="Data in the software">
        <LegalList
          items={[
            "Sign-in details: name, email address, phone number, role and a protected form of the password.",
            "Customer and supplier details: name, phone number, email, address, tax number and bank details where needed.",
            "Business records: quotations, orders, invoices, payments, stock, expenses and uploaded documents.",
            "Staff records: contact details, attendance, leave, salary and travel. If a business uses attendance or travel tracking, this includes location.",
            "Activity records: what was changed, by whom and when, with the IP address.",
          ]}
        />
      </LegalSection>

      <LegalSection title="Data from WhatsApp and Meta">
        <p>When a business connects its WhatsApp Business number, we receive:</p>
        <LegalList
          items={[
            "The IDs of its business, WhatsApp account and phone number, and an access key that lets the software send messages for it.",
            "Its message templates and whether Meta has approved them.",
            "Whether each message was sent, delivered, read or failed.",
            "Messages that customers send to that number, with the sender's phone number and WhatsApp name.",
          ]}
        />
        <p>
          We use this only to provide that business&rsquo;s own messaging: invoices, payment receipts,
          payment reminders, order and delivery updates, and replies. We do not sell it, use it for
          advertising, use it to train AI models, or share it with other businesses that use our
          software, unless they share the same WhatsApp number.
        </p>
      </LegalSection>

      <LegalSection title="WhatsApp messages and your choice">
        <p>
          Automatic WhatsApp messages are sent only to customers whose agreement the business has
          recorded. To stop them, reply <strong>STOP</strong> to any message. To start them again,
          reply <strong>START</strong>. You can also ask the business directly.
        </p>
      </LegalSection>

      <LegalSection title="Who else handles the data">
        <p>We share data only with the services needed to run the software:</p>
        <LegalList
          items={[
            "Hostinger, which provides the server.",
            "Meta, which delivers WhatsApp messages.",
            "The email service that delivers invoices, sign-in links and notices.",
            "OpenStreetMap, OSRM and ipwho.is, for place names, travel routes and approximate location when location features are used.",
            "A GST lookup service, when a tax number is checked.",
            "Google Fonts, which supplies the lettering on our pages and can see a visitor's IP address.",
          ]}
        />
        <p>We may also disclose data when the law requires it.</p>
      </LegalSection>

      <LegalSection title="How long data is kept">
        <p>
          Data is kept while the business uses the software. Some records, such as invoices and
          accounts, must be kept for the period set by tax and accounting law. After a confirmed
          deletion request, we delete other data within 30 days. See{" "}
          <Link to="/data-deletion" className="font-medium text-accent underline">
            how to ask for deletion
          </Link>
          .
        </p>
      </LegalSection>

      <LegalSection title="How data is protected">
        <p>
          Connections to the software are encrypted. People must sign in, and see only what their role
          allows. WhatsApp access keys are kept on our server with restricted access and are never
          shown in the software. No system is completely secure, so please tell us at once if you
          notice a problem.
        </p>
      </LegalSection>

      <LegalSection title="Storage in your browser">
        <p>
          The software stores your sign-in, unfinished drafts and display choices in your browser so
          that it works. We do not use advertising or tracking cookies.
        </p>
      </LegalSection>

      <LegalSection title="Your rights">
        <p>
          You can ask to see, correct or delete your data, or withdraw your agreement. Ask the business
          that holds your details first, because it decides about its own records. You can also write to
          us at <ContactEmail /> and we will help or pass on your request.
        </p>
      </LegalSection>

      <LegalSection title="Changes and contact">
        <p>
          If this policy changes, we will update this page and its date. For questions or complaints,
          write to <ContactEmail /> or {softwareProvider.name}, {softwareProvider.address}.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
