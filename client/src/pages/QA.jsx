import { PageHeader, Panel } from '../components/ui.jsx';
import { TestResults } from '../components/TestResults.jsx';

export default function QA() {
  return (
    <>
      <PageHeader title="QA and Testing" subtitle="Selene lint, StyLua format, Luau unit specs and Studio playtests, with the repair loop's before/after results" />
      <div className="p-6"><Panel bodyClass=""><TestResults /></Panel></div>
    </>
  );
}
