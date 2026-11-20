import { Link } from "react-router-dom";
import { Page } from "@/layout/Page";
import { pages } from "@/routes";

export default function NotFoundPage() {
  return (
    <Page title="Page not found" description="This page doesn't exist.">
      <p>
        There's nothing here. <Link to={pages.journey.path}>Back to the journey</Link>.
      </p>
    </Page>
  );
}
