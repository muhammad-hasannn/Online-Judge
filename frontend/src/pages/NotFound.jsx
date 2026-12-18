import { Link } from "react-router-dom";
import Roundbox from "../components/Roundbox.jsx";

export default function NotFound() {
  return (
    <Roundbox title="Page not found">
      <p>There is nothing at this address.</p>
      <p>
        <Link to="/">Go to the home page</Link>
      </p>
    </Roundbox>
  );
}
