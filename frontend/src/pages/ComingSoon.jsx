import Roundbox from "../components/Roundbox.jsx";

// Temporary placeholder so menu links work before their module is built.
export default function ComingSoon({ title, module }) {
  return (
    <Roundbox title={title}>
      <p>This page is built in module {module}.</p>
    </Roundbox>
  );
}
