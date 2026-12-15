import { createContext, useContext, useState } from "react";

const ResumeContext = createContext(null);

export function ResumeProvider({ children }) {
  const [activeResumeFile, setActiveResumeFile] = useState(null);
  const [lastAnalysis, setLastAnalysis] = useState(null);

  const selectResumeFile = (file) => {
    setActiveResumeFile(file);
    setLastAnalysis(null);
  };

  const clearResumeFile = () => {
    setActiveResumeFile(null);
    setLastAnalysis(null);
  };

  return (
    <ResumeContext.Provider
      value={{
        activeResumeFile,
        setActiveResumeFile,
        selectResumeFile,
        clearResumeFile,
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
