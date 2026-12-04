import { Diagram } from '@drawsmith/react';

// [!mark text:11]
const signUp = `journey
  title Signing up
  section Find us
    Home page: 4: Visitor
    Compare plans: 2: Visitor
  section Sign up
    Fill the form: 3: Visitor
    Confirm email: 1: Visitor, Mailer
  section First use
    First diagram: 5: New user
    Invite a friend: 4: New user`;

export default function Home() {
  return (
    <div className='mx-auto w-full max-w-3xl p-8'>
      {/* [!mark diagram] */}
      <Diagram source={signUp} title='Signing up' colors='system' />
    </div>
  );
}
