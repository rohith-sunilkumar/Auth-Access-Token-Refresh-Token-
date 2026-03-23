import { useEffect, useState } from "react";
import API from "../api/axios";
import axios from "axios";
import { useNavigate } from "react-router-dom";

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [refreshStatus, setRefreshStatus] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    const fetchData = async () => {
      try {
        const res = await API.get("/protected");
        console.log("✅ Protected route response:", res.data);
        setData(res.data);
      } catch (err) {
        console.error("❌ Failed to fetch protected data:", err.message);
      }
    };

    fetchData();
  }, []);

  // ✅ LOGOUT FUNCTION
  const handleLogout = async () => {
    try {
      await API.post("/auth/logout"); // backend clears cookie
      localStorage.removeItem("accessToken"); // remove access token
      console.log("✅ Logged out");
      navigate("/login"); // redirect
    } catch (err) {
      console.error("❌ Logout failed:", err.message);
    }
  };

  const testRefreshManually = async () => {
    setRefreshStatus("Testing refresh...");
    try {
      console.log("Cookies in document:", document.cookie);

      const res = await axios.post(
        "http://localhost:3000/api/auth/refresh", // ✅ FIXED PORT
        {},
        { withCredentials: true }
      );

      console.log("✅ Manual refresh successful:", res.data);
      localStorage.setItem("accessToken", res.data.accessToken);
      setRefreshStatus("✅ Refresh successful! New token stored.");
    } catch (err) {
      console.error("❌ Manual refresh failed:", {
        status: err.response?.status,
        message: err.response?.data?.msg,
      });
      setRefreshStatus(`❌ Refresh failed`);
    }
  };

  const deleteAccessToken = () => {
    localStorage.removeItem("accessToken");
    setRefreshStatus("Access token deleted");
  };

  return (
    <div>
      <h1>Dashboard</h1>
      {data && <p>{data.msg}</p>}

      {/* ✅ LOGOUT BUTTON */}
      <button
        onClick={handleLogout}
        style={{
          marginTop: "10px",
          background: "red",
          color: "white",
          padding: "8px",
          border: "none",
          cursor: "pointer",
        }}
      >
        Logout
      </button>

      <div style={{ marginTop: "20px", border: "1px solid #ccc", padding: "10px" }}>
        <h3>Debug Tools:</h3>

        <button onClick={deleteAccessToken} style={{ marginRight: "10px" }}>
          Delete Access Token
        </button>

        <button onClick={testRefreshManually} style={{ marginRight: "10px" }}>
          Test Refresh Manually
        </button>

        {refreshStatus && <p><strong>{refreshStatus}</strong></p>}

        <p style={{ fontSize: "12px", color: "#666" }}>
          Check Console (F12) for logs
        </p>
      </div>
    </div>
  );
}