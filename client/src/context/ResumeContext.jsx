import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { subscribeAuthSessionChange } from "../services/api";

const ResumeContext = createContext(null);

export function ResumeProvider({ children }) {
  const [activeResumeFile, setActiveResumeFile] = useState(null);
  const [lastAnalysis, setLastAnalysis] = useState(null);
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const sessionEpochRef = useRef(0);
  const abortCallbacksRef = useRef(new Set());

  const getSessionEpoch = useCallback(() => sessionEpochRef.current, []);

  const registerAbortCallback = useCallback((fn) => {
    if (typeof fn !== "function") return () => {};
    abortCallbacksRef.current.add(fn);
    return () => abortCallbacksRef.current.delete(fn);
  }, []);

  const resetSessionState = useCallback(() => {
    sessionEpochRef.current += 1;
    for (const abortFn of abortCallbacksRef.current) {
      try {
        abortFn();
      } catch {
        // Ignore individual abort hook errors during session reset
      }
    }
    setActiveResumeFile(null);
    setLastAnalysis(null);
    setSessionEpoch(sessionEpochRef.current);
  }, []);

  useEffect(() => {
    return subscribeAuthSessionChange((detail) => {
      if (
        detail?.reason === "logout" ||
        detail?.reason === "session_expired" ||
        detail?.reason === "account_switched"
      ) {
        resetSessionState();
      }
    });
  }, [resetSessionState]);

  const selectResumeFile = (file) => {
    setActiveResumeFile(file);
    setLastAnalysis(null);
  };

  const clearResumeFile = () => {
    resetSessionState();
  };

  return (
    <ResumeContext.Provider
      value={{
        activeResumeFile,
        setActiveResumeFile,
        selectResumeFile,
        clearResumeFile,
        resetSessionState,
        registerAbortCallback,
        getSessionEpoch,
        sessionEpoch,
        lastAnalysis,
        setLastAnalysis,
      }}
    >
      {children}
    </ResumeContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useResumeSession() {
  const context = useContext(ResumeContext);
  if (!context) {
    throw new Error("useResumeSession must be used within a ResumeProvider");
  }
  return context;
}
