import { useState } from "react";

/** Add your relevant code here for the issue to reproduce */
export default function Home() {
  const [count, setCount] = useState(0);
  return <div>
    <p>You clicked {count} times</p>
    <button onClick={() => setCount(count + 1)}>
      Click me
    </button>
  </div>;
}
