import React from "react";
import { AppProviders } from "./app/providers/AppProviders";
import { useFeedback } from "./app/providers/FeedbackProvider";
import { useAppNavigation } from "./app/providers/AppNavigationProvider";
import { useMockAuth } from "./app/providers/MockAuthProvider";
import { ErrorBoundary } from "./components/feedback/ErrorBoundary";
import { AuthScreen } from "./features/auth/AuthScreen";
import {
  type OnboardingFirstAction,
  OnboardingScreen,
} from "./features/onboarding/OnboardingScreen";
import { DashboardLayout } from "./components/layout/DashboardLayout";
import { useDemoDataActions } from "./features/demo/hooks/useDemoDataActions";
import { Button } from "./components/ui/Button";
import { Card } from "./components/ui/Card";
import { USES_HTTP_API } from "./services/api/apiMode";

// Sub views mapping
import { DashboardView } from "./features/dashboard/DashboardView";
import { ExpenseLedgerView } from "./features/expenses/ExpenseLedgerView";
import { IncomeLedgerView } from "./features/incomes/IncomeLedgerView";
import { BudgetManagerView } from "./features/budgets/BudgetManagerView";
import { SavingsGoalsView } from "./features/goals/SavingsGoalsView";
import { ReceiptScannerView } from "./features/receipts/ReceiptScannerView";
import { ProfileSettingsView } from "./features/profile/ProfileSettingsView";

const IS_PUBLIC_DEMO = import.meta.env.MODE === "pages" && !USES_HTTP_API;

function AppContent() {
  const {
    isAuthenticated,
    isOnboarded,
    currentUser,
    completeOnboarding,
    login,
    signup,
    authenticateWithGoogle,
  } = useMockAuth();
  const { activeView, setActiveView } = useAppNavigation();
  const { showSuccess, showError } = useFeedback();
  const { loadSampleData } = useDemoDataActions();
  const [isStartingDemo, setIsStartingDemo] = React.useState(false);

  const completeOnboardingWithAction = (action: OnboardingFirstAction) => {
    const firstActionView = {
      "add-expense": "expenses",
      "connect-account": "profile",
      "scan-receipt": "receipts",
      "create-budget": "budgets",
      "load-sample-data": "dashboard",
      skip: "dashboard",
    } as const;

    if (action === "load-sample-data") {
      void loadSampleData();
      showSuccess("Starter sample data loaded.");
    }

    setActiveView(firstActionView[action]);
    completeOnboarding();
  };

  const startPublicDemo = async () => {
    setIsStartingDemo(true);
    try {
      // These are fixed mock-only values, not real account credentials.
      const signedIn = await login("demo@example.com", "public-demo", "Demo User");
      if (!signedIn) {
        showError("Could not start the demo. Please try again.");
        return;
      }
      if (!isOnboarded) {
        completeOnboardingWithAction("load-sample-data");
      }
      setActiveView("dashboard");
    } finally {
      setIsStartingDemo(false);
    }
  };

  // If user is not authenticated, load interactive credential access
  if (!isAuthenticated) {
    if (IS_PUBLIC_DEMO) {
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
          <Card className="w-full max-w-md text-center space-y-4">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
              Expense Tracker &amp; Budget Manager
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Explore expenses, budgets, and savings goals with sample data. This public demo stores data in your browser and does not connect to real bank accounts. Do not enter real financial or personal information.
            </p>
            <Button className="w-full" disabled={isStartingDemo} onClick={startPublicDemo}>
              {isStartingDemo ? "Starting demo." : "Explore demo"}
            </Button>
          </Card>
        </div>
      );
    }
    return (
      <AuthScreen
        onLogin={login}
        onSignup={signup}
        onGoogleLogin={authenticateWithGoogle}
      />
    );
  }

  // If authenticated but sandbox onboarding disclosures have not been approved, display Onboarding
  if (!isOnboarded) {
    return (
      <OnboardingScreen
        onComplete={completeOnboardingWithAction}
        userName={currentUser?.name || "Demo User"}
      />
    );
  }

  return (
    <DashboardLayout>
      {IS_PUBLIC_DEMO && (
        <p role="status" className="mb-4 rounded-lg bg-indigo-50 dark:bg-indigo-950 p-3 text-xs text-indigo-800 dark:text-indigo-200">
          Public demo � Sample data and browser storage only. Do not enter real personal or financial information.
        </p>
      )}
      {activeView === "dashboard" && <DashboardView />}
      {activeView === "expenses" && <ExpenseLedgerView />}
      {activeView === "income" && <IncomeLedgerView />}
      {activeView === "budgets" && <BudgetManagerView />}
      {activeView === "goals" && <SavingsGoalsView />}
      {activeView === "receipts" && <ReceiptScannerView />}
      {activeView === "profile" && <ProfileSettingsView />}
    </DashboardLayout>
  );
}

export default function App() {
  return (
    <AppProviders>
      <ErrorBoundary>
        <AppContent />
      </ErrorBoundary>
    </AppProviders>
  );
}
