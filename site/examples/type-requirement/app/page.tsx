import { Diagram } from '@drawsmith/react';

// [!mark text:23]
const passwordReset = `requirementDiagram
  functionalRequirement reset {
    id: AUTH-4
    text: A person can reset a forgotten password by email.
    risk: medium
    verifymethod: test
  }
  performanceRequirement fast {
    id: AUTH-5
    text: The reset email arrives within a minute.
    risk: low
    verifymethod: analysis
  }
  element mailer {
    type: service
    docref: services/mailer
  }
  element "reset test" {
    type: test suite
  }
  mailer - satisfies -> reset
  "reset test" - verifies -> reset
  fast - refines -> reset`;

export default function Home() {
  return (
    <div className='mx-auto w-full max-w-3xl p-8'>
      {/* [!mark diagram] */}
      <Diagram source={passwordReset} title='Password reset' colors='system' />
    </div>
  );
}
