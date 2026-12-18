import { Component } from "react";

// Last line of defence: if a page crashes while rendering, show a message instead of a blank screen.
export default class ErrorBoundary extends Component {
  state = { crashed: false };

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  componentDidCatch(error) {
    console.error("Page crashed:", error);
  }

  render() {
    if (this.state.crashed) {
      return (
        <div className="state-view state-error" role="alert">
          <p>Something went wrong while showing this page.</p>
          <button type="button" className="btn" onClick={() => window.location.reload()}>
            Reload page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
