import { Routes, Route } from "react-router-dom";
import MarketingPage from "./marketing/MarketingPage";
import LoginPage from "./pages/LoginPage";
import SignupPage from "./pages/SignupPage";
import DashboardPage from "./pages/DashboardPage";
import ApiKeysPage from "./pages/ApiKeysPage";
import LookupsHistoryPage from "./pages/LookupsHistoryPage";
import AccountPage from "./pages/AccountPage";
import NotFoundPage from "./pages/NotFoundPage";
import PhoneValidatorPage from "./tools/PhoneValidatorPage";
import EmailCheckerPage from "./tools/EmailCheckerPage";
import IpLookupPage from "./tools/IpLookupPage";
import { AuthedLayout } from "./components/Layout";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<MarketingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/tools/validate-phone" element={<PhoneValidatorPage />} />
      <Route path="/tools/check-email" element={<EmailCheckerPage />} />
      <Route path="/tools/lookup-ip" element={<IpLookupPage />} />
      <Route element={<AuthedLayout />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/api-keys" element={<ApiKeysPage />} />
        <Route path="/lookups-history" element={<LookupsHistoryPage />} />
        <Route path="/account" element={<AccountPage />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
