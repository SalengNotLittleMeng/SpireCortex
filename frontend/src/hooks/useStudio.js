import { useEffect, useState, useCallback, useRef } from "react";
import { request } from "../services/api";
export function useStudio() {
  const [studio, setStudio] = useState({}),
    [message, setMessage] = useState("");
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const current = ++generation.current;
    try {
      const data = await request();
      if (current === generation.current) setStudio(data);
    } catch {
      if (current === generation.current)
        setStudio((old) => ({ ...old, disconnected: true }));
    }
  }, []);
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 900);
    return () => clearInterval(timer);
  }, [refresh]);
  async function send(op, id = studio.x?.id, policy) {
    setMessage("");
    try {
      await request({ op, id, policy });
    } catch (error) {
      setMessage(error.message);
    }
    await refresh();
  }
  return { studio, message, send };
}
