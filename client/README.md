# Frontend - Auth Client Documentation

## Overview
This is a React-based frontend application that implements JWT-based authentication with automatic token refresh functionality. It uses Vite for fast development and builds, React Router for navigation, and Axios for HTTP requests.

## Tech Stack
- **Framework**: React (v19.2.4)
- **Build Tool**: Vite (v8.0.1)
- **HTTP Client**: Axios (v1.13.6)
- **Routing**: React Router DOM (v7.13.1)
- **Styling**: CSS
- **Linting**: ESLint with React plugins

## Project Structure

```
client/
├── index.html                # Entry HTML file
├── vite.config.js            # Vite configuration
├── package.json              # Dependencies and scripts
├── src/
│   ├── main.jsx              # React entry point
│   ├── App.jsx               # Main App component with routes
│   ├── App.css               # App styles
│   ├── index.css             # Global styles
│   ├── api/
│   │   └── axios.js          # Axios setup with interceptors
│   ├── context/
│   │   └── AuthContext.jsx   # Authentication context & provider
│   ├── components/
│   │   └── ProtectedRoute.jsx # Protected route wrapper
│   ├── pages/
│   │   ├── Login.jsx         # Login page
│   │   ├── Register.jsx      # Registration page
│   │   └── Dashboard.jsx     # Dashboard (protected page)
│   └── assets/               # Static assets
```

## File Documentation

### 1. **index.html** - Entry Point
**Purpose**: HTML template that gets served to browser. Contains root div where React mounts.

**Key Elements**:
- `<div id="root"></div>` - Root DOM node where React app mounts
- Script src points to `main.jsx` for Vite to bundle

**Why Needed**:
- Browser requires HTML entry point
- Vite uses this as template

---

### 2. **main.jsx** - React Entry Point
**Purpose**: Initializes React application and mounts it to DOM.

**Process**:
1. Imports React, ReactDOM, and App component
2. Finds root element in HTML
3. Creates React root
4. Renders App component into root

**Why Separate from App.jsx**:
- main.jsx handles initialization
- App.jsx contains application logic
- Clean separation of concerns

---

### 3. **App.jsx** - Main Application Component
**Purpose**: Sets up routing and authentication context for entire application.

**Key Elements**:

```jsx
<AuthProvider>                    // Wraps entire app with auth context
  <BrowserRouter>                 // Enables client-side routing
    <Routes>
      <Route path="/" element={<Login />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/dashboard" element={
        <ProtectedRoute>          // Protects route from unauthorized access
          <Dashboard />
        </ProtectedRoute>
      } />
    </Routes>
  </BrowserRouter>
</AuthProvider>
```

**Routes**:
- `/` & `/login` - Login page (public)
- `/register` - Registration page (public)
- `/dashboard` - Protected dashboard (requires authentication)

**Why This Structure**:
- `AuthProvider` makes auth state available globally
- `BrowserRouter` enables client-side navigation without page reloads
- `ProtectedRoute` ensures only authenticated users can access dashboard
- Separate import prevents circular dependencies

---

### 4. **api/axios.js** - HTTP Client with Interceptors
**Purpose**: Configures Axios and handles automatic token refresh functionality.

#### **Setup**:
```javascript
const API = axios.create({
  baseURL: "http://localhost:3000/api",
  withCredentials: true,  // Enables sending cookies
});
```

**Why withCredentials**:
- Allows httpOnly cookies (refreshToken) to be sent with requests
- Necessary for refresh token stored in cookies to be accessible

#### **Global Variables**:
```javascript
let isRefreshing = false;      // Prevents multiple simultaneous refresh attempts
let failedQueue = [];          // Queues failed requests during refresh
```

---

#### **Function: `processQueue(error, token)`**
**What it does**: Processes queued requests after token refresh completes.

**Parameters**:
- `error` - Error from refresh (if any)
- `token` - New access token (if successful)

**Process**:
1. Iterate through all queued requests
2. If error occurred, reject each queued request
3. If successful, resolve each with new token
4. Clear the queue

**Why Needed**:
- When multiple requests fail with 401, only one refresh should happen
- Other requests wait for new token instead of each trying to refresh
- Prevents thundering herd of refresh requests

---

#### **Request Interceptor**:
```javascript
API.interceptors.request.use((req) => {
  const token = localStorage.getItem("accessToken");
  if (token) {
    req.headers.Authorization = `Bearer ${token}`;
  }
  return req;
});
```

**What it does**: Automatically attaches access token to every API request.

**Process**:
1. Get access token from localStorage
2. If exists, add to Authorization header as "Bearer <token>"
3. Every request includes this header

**Why Needed**:
- Backend expects token in Authorization header
- Centralizes token attachment (avoid repeating in every API call)
- Runs before every request automatically

---

#### **Response Interceptor** (Main Logic):
```javascript
API.interceptors.response.use(
  (res) => res,  // If successful, return response
  async (error) => {  // If error, handle it
```

**What it does**: Handles 401 errors by automatically refreshing token and retrying request.

**Complex Flow**:

```
API Request fails with 401
    ↓
Is this the first attempt? (check originalRequest._retry)
    ↓
Mark request as already attempted (to prevent infinite loop)
    ↓
Is another refresh already happening?
    ├─ YES: Queue this request, wait for refresh to complete
    │          ↓
    │       Use new token to retry original request
    │
    └─ NO: Start refresh process
             ↓
          Set isRefreshing = true (block other refreshes)
             ↓
          Send refresh request with httpOnly cookie
             ↓
          Get new access token
             ↓
          Save new token to localStorage
             ↓
          Process all queued requests with new token
             ↓
          Retry original request with new token
             ↓
          Set isRefreshing = false
             ↓
          If refresh failed: clear localStorage, redirect to login
```

**Key Parts**:

1. **Prevent Infinite Loop**:
   ```javascript
   if (error.response?.status === 401 && !originalRequest._retry)
   ```
   - Only refresh if 401 AND not already attempted
   - `originalRequest._retry` becomes true after first attempt

2. **Queue Management**:
   ```javascript
   if (isRefreshing) {
     return new Promise((resolve, reject) => {
       failedQueue.push({ resolve, reject });
     }).then((token) => {
       originalRequest.headers.Authorization = `Bearer ${token}`;
       return API(originalRequest);
     });
   }
   ```
   - If refresh already happening, add request to queue
   - Queue processed when refresh completes
   - Prevents multiple simultaneous refresh attempts

3. **Actual Refresh**:
   ```javascript
   const res = await axios.post(
     "http://localhost:3000/api/auth/refresh",
     {},
     { withCredentials: true }
   );
   ```
   - Send refresh request with cookies
   - Separate axios instance (not the interceptor) to avoid recursion

**Why This Complexity**:
- **Automatic Token Refresh**: User doesn't need to manually log back in
- **Seamless Experience**: Failed requests are retried automatically
- **Prevents Race Conditions**: Multiple failing requests don't cause multiple refreshes
- **Fallback to Login**: If refresh fails, user is logged out

---

### 5. **context/AuthContext.jsx** - Authentication State Management
**Purpose**: Manages global authentication state and provides auth functions to entire app.

#### **State Variables**:
```javascript
const [user, setUser] = useState(null);           // Currently logged-in user
const [isAuthenticated, setIsAuthenticated] = useState(false);  // Auth status
const [loading, setLoading] = useState(true);     // Loading during initialization
```

---

#### **Hook: `useEffect()` - Initialization**
**What it does**: Checks if user is already logged in when app loads.

**Process**:
1. Check if access token exists in localStorage
2. If yes, user is authenticated (already has valid session)
3. If no token, try to refresh using refresh token (stored in cookie)
4. If refresh succeeds, user is authenticated
5. If refresh fails, user must log in again
6. Set loading to false regardless (initialization complete)

**Why Needed**:
- On page refresh, need to restore user's authentication status
- Users shouldn't be logged out just because page reloaded
- httpOnly cookie persists across page reloads

**Timeline**:
```
App starts
    ↓
useEffect runs
    ↓
setLoading(true) is assumed initially
    ↓
Check localStorage for accessToken
    ├─ EXISTS: setIsAuthenticated(true) → setLoading(false) → DONE
    │
    └─ NOT EXISTS: Try to refresh
       ├─ REFRESH SUCCEEDS: Save token → setIsAuthenticated(true) → setLoading(false)
       │
       └─ REFRESH FAILS: setIsAuthenticated(false) → setLoading(false)
```

---

#### **Function: `login(data)`**
**What it does**: Authenticates user and stores access token.

**Parameters**:
- `data` - Object containing {email, password}

**Process**:
1. Send login request to backend with credentials
2. Receive access token in response
3. Store access token in localStorage
4. Set isAuthenticated to true
5. Return response data

**Error Handling**:
- Throws error if request fails (caught by component)

**Why localStorage for Access Token**:
- Need to send it with every request
- JavaScript needs access to add to Authorization header
- Not vulnerable like traditional sessions (token is signed and verified)

---

#### **Function: `register(data)`**
**What it does**: Creates new user account.

**Parameters**:
- `data` - Object containing {name, email, password}

**Process**:
1. Send registration request to backend
2. If successful, return (user should navigate to login)
3. If error, throw it (component catches and shows error)

**Why No State Change**:
- Registration doesn't log user in automatically
- User must log in separately after registering

---

#### **Function: `logout()`**
**What it does**: Clears authentication and invalidates tokens.

**Process**:
1. Call backend logout endpoint
   - Backend clears refresh token from database
   - Backend sends Set-Cookie header to clear cookie
2. Catch errors but continue regardless (user wants to log out)
3. Remove access token from localStorage
4. Set isAuthenticated to false
5. Clear user data (if any)

**Why This Order**:
- Best effort to inform backend (but continue even if it fails)
- User can log out locally even if network fails
- Complete cleanup happens regardless

---

#### **Context Provider**:
```javascript
<AuthContext.Provider value={{
  user, setUser, isAuthenticated, loading, login, register, logout
}}>
  {children}
</AuthContext.Provider>
```

**Provided Values**:
- `user` - Current user data (state)
- `setUser` - Function to update user (state)
- `isAuthenticated` - Boolean indicating if authenticated
- `loading` - Boolean indicating if still checking authentication
- `login()` - Async function to log in
- `register()` - Async function to register
- `logout()` - Async function to log out

**Why Context Pattern**:
- Avoids prop drilling (passing data through multiple component levels)
- Global state accessible anywhere via useContext
- Clean API for consuming components

---

### 6. **components/ProtectedRoute.jsx** - Route Protection
**Purpose**: Wrapper component that prevents unauthorized access to protected routes.

#### **Key Function**:
```javascript
export default function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useContext(AuthContext);

  if (loading) {
    return <div>Loading...</div>;  // Show while checking auth status
  }

  if (!isAuthenticated) {
    return <Navigate to="/" />;    // Redirect to login if not authenticated
  }

  return children;                  // Render protected component if authenticated
}
```

**Logic Flow**:
```
Component loads
    ↓
Check loading status
    ├─ STILL LOADING: Show "Loading..." (wait for auth check to complete)
    │
    └─ DONE LOADING:
       └─ Check isAuthenticated
          ├─ FALSE: Redirect to "/" (login page) using React Router <Navigate>
          │
          └─ TRUE: Render children (the protected component)
```

**Usage**:
```jsx
<Route path="/dashboard" element={
  <ProtectedRoute>
    <Dashboard />
  </ProtectedRoute>
} />
```

**Why Needed**:
- Prevents unauthorized users from viewing protected pages
- If user tries to manually type `/dashboard` URL, redirects to login
- Shows loading state while verifying authentication

**Why Navigate instead of Redirect**:
- React Router v7 uses `<Navigate>` (newer syntax)
- Redirects without page reload (client-side navigation)
- Prevents flashing of protected content

---

### 7. **pages/Login.jsx** - Login Page Component
**Purpose**: User interface for logging in.

#### **Component Structure**:
```jsx
export default function Login() {
  const { login } = useContext(AuthContext);      // Get login function
  const navigate = useNavigate();                   // Navigate after login

  const [form, setForm] = useState({               // Form state
    email: "",
    password: "",
  });

  const [error, setError] = useState("");          // Error message state
```

#### **Key Function: `handleSubmit(e)`**
**What it does**: Processes login form submission.

**Process**:
1. Prevent default form submission (e.preventDefault)
2. Clear any previous errors
3. Call login() function from context with form data
4. If successful, navigate to dashboard
5. If error, extract error message and display

**Error Handling**:
```javascript
catch (err) {
  setError(err.response?.data?.msg || "Login failed");
}
```
- `err.response?.data?.msg` - Error message from backend
- Fallback to "Login failed" if no specific message

#### **Form Inputs**:
```jsx
<input
  type="email"
  placeholder="Email"
  required
  value={form.email}
  onChange={(e) =>
    setForm({ ...form, email: e.target.value })
  }
/>
```

**Form State Management**:
- `value={form.email}` - Controlled input (React controls value)
- `onChange` - Updates state on each keystroke
- `...form` - Spread operator preserves other form fields

**Why Controlled Inputs**:
- React always knows current form values
- Easy to validate before submission
- Single source of truth for form data

#### **Navigation Link**:
```jsx
<Link to="/register">Register</Link>
```
- Uses React Router Link for client-side navigation
- No page reload

---

### 8. **pages/Register.jsx** - Registration Page Component
**Purpose**: User interface for creating new account.

#### **Component Structure**:
Similar to Login.jsx but with additional `name` field.

```jsx
const [form, setForm] = useState({
  name: "",      // Additional field
  email: "",
  password: "",
});
```

#### **Key Function: `handleSubmit(e)`**
**What it does**: Processes registration form submission.

**Process**:
1. Prevent default form submission
2. Clear previous errors
3. Call register() function with form data
4. If successful, navigate to login (user must login after registering)
5. If error, display error message

**Why Navigate to Login After Registration**:
- Registration creates account but doesn't log user in
- User must explicitly log in with credentials
- Confirms user has valid credentials

#### **Differences from Login**:
- 3 form fields instead of 2 (adds `name`)
- Navigates to `/login` instead of `/dashboard` after success
- Form validation includes name field

---

### 9. **pages/Dashboard.jsx** - Protected Dashboard Page
**Purpose**: Example of a protected page that shows authenticated user's dashboard.

#### **Key Functions**:

##### **`useEffect()` - Fetch Protected Data**
```javascript
useEffect(() => {
  const fetchData = async () => {
    try {
      const res = await API.get("/protected");
      setData(res.data);
    } catch (err) {
      console.error("❌ Failed to fetch protected data:", err.message);
    }
  };
  fetchData();
}, []);
```

**What it does**: Fetches protected data from backend when component mounts.

**Why API instead of axios**:
- Uses configured API client with interceptors
- Automatically includes access token
- Handles 401 errors with token refresh

---

##### **`handleLogout()` Function**
```javascript
const handleLogout = async () => {
  try {
    await API.post("/auth/logout");           // Tell backend
    localStorage.removeItem("accessToken");   // Clear local storage
    navigate("/login");                       // Redirect
  } catch (err) {
    console.error("❌ Logout failed:", err.message);
  }
};
```

**What it does**: Logs user out.

**Process**:
1. Call backend logout endpoint
   - Backend clears refresh token from database
   - Backend sends Set-Cookie to clear cookie
2. Remove access token from localStorage
3. Redirect to login page

**Why Three Steps**:
- **Backend call**: Invalidates refresh token (prevents others from using it)
- **localStorage removal**: Prevents reusing token
- **Navigation**: Redirects user to login page

---

##### **`testRefreshManually()` Function**
**What it does**: Testing function to manually trigger token refresh (for debugging).

**Why Included**:
- Allows testing refresh token functionality
- Useful for development and debugging
- Not needed in production

---

#### **Component Display**:
```jsx
{data && <p>{data.msg}</p>}
```
- Shows protected data if successfully fetched
- Used after component confirmation that user is authenticated

---

## Authentication Flow Diagrams

### Complete Login Flow
```
User enters email/password
    ↓
Click Login button
    ↓
handleSubmit() in Login.jsx calls login() from context
    ↓
login() sends POST /api/auth/login to backend
    ↓
Backend verifies credentials
    ↓
Backend generates and returns accessToken
    ↓
Backend sets httpOnly cookie with refreshToken
    ↓
Frontend saves accessToken to localStorage
    ↓
Frontend sets isAuthenticated = true
    ↓
Component navigates to /dashboard
    ↓
ProtectedRoute allows access
    ↓
Dashboard renders
```

### API Request Flow with Interceptors
```
Application calls API.get("/protected")
    ↓
Request Interceptor runs
    ├─ Get accessToken from localStorage
    ├─ Add "Authorization: Bearer <token>" header
    └─ Send request
        ↓
Backend receives request
    ├─ Verify Authorization header
    ├─ Verify JWT signature
    └─ Return protected data
        ↓
Response Interceptor runs
    └─ Return response to application
```

### Token Refresh Flow (Auto-Triggered)
```
API request returns 401 Unauthorized
    ↓
Response Interceptor catches error
    ↓
Is this first attempt? Yes
    ├─ Mark as attempted
    └─ Is another refresh happening? No
        ├─ Set isRefreshing = true
        ├─ Send refresh request with cookies
        │  (Backend reads httpOnly refreshToken cookie)
        │      ↓
        │  Backend generates new accessToken
        │      ↓
        │  Backend sets new refreshToken cookie
        │      ↓
        │  Backend returns new accessToken
        │
        ├─ Save new accessToken to localStorage
        ├─ Process queued requests with new token
        ├─ Retry original request with new token
        ├─ Set isRefreshing = false
        └─ Return retried response
```

### Page Refresh with Session Restoration
```
User refreshes page (F5)
    ↓
React app reloads
    ↓
App.jsx renders
    ↓
AuthProvider component initializes
    ↓
useEffect() in AuthContext runs
    ├─ Check localStorage for accessToken
    ├─ If exists: set isAuthenticated = true
    │
    └─ If not exists:
       ├─ httpOnly refreshToken cookie still exists (browser keeps it)
       ├─ Send POST /api/auth/refresh with cookies
       │  (Browser automatically includes httpOnly cookie)
       │
       ├─ Backend verifies refreshToken
       ├─ Backend returns new accessToken
       ├─ Save accessToken to localStorage
       └─ Set isAuthenticated = true
           ↓
ProtectedRoute sees isAuthenticated = true
    ↓
User stays on dashboard (not logged out)
```

---

## Environment Setup

### Development Server
```bash
# Install dependencies
npm install

# Start development server (with hot module replacement)
npm run dev
```

Runs on `http://localhost:5173` by default.

### Build for Production
```bash
npm run build
```

Creates optimized build in `dist/` folder.

### Linting
```bash
npm run lint
```

Checks code with ESLint.

---

## Configuration

### API Base URL
Located in `src/api/axios.js`:
```javascript
const API = axios.create({
  baseURL: "http://localhost:3000/api",  // Must match backend URL
  withCredentials: true,
});
```

Change backend URL here if server runs on different address.

---

## Key Concepts Explained

### Why Two Different Tokens?

**Access Token** (Short-lived):
- Sent with every API request
- Valid for 15-30 minutes
- If compromised, damage is limited
- Stored in localStorage (JavaScript accessible)

**Refresh Token** (Long-lived):
- Used only to get new access tokens
- Valid for 7-30 days
- If compromised, attacker can get new access tokens
- Stored in httpOnly cookie (JavaScript cannot access)
- Refresh token rotation prevents stolen token reuse

### Why Interceptors?

**Request Interceptor**:
- Automatically adds token to Authorization header
- Prevents forgetting to add token to requests
- Centralized logic for all requests

**Response Interceptor**:
- Automatically handles 401 errors
- Transparently refreshes token
- Retries failed requests with new token
- Seamless to user and calling code

### Why Queue for Failed Requests?

When multiple requests fail with 401 simultaneously:
- Without queue: Each request tries to refresh → Multiple refresh calls → Unnecessary load
- With queue: First request triggers refresh, others wait for result → Only one refresh call → Prevents race conditions

### Why ProtectedRoute?

- Wrapper component approach is idiomatic React
- Can add additional logic (permissions, roles, etc.)
- Prevents rendering protected component briefly before redirecting
- Cleaner than scattered authorization checks

---

## Common Issues & Solutions

| Issue | Cause | Solution |
|-------|-------|----------|
| "Not authorized" error | Missing Authorization header | Ensure accessToken is in localStorage |
| 401 errors not retrying | Interceptor not configured | Check axios.js is imported correctly |
| Session lost on page refresh | Refresh token not in cookie | Verify `withCredentials: true` in both frontend and backend |
| CORS errors | Backend not allowing frontend origin | Check CORS origin in backend server.js |
| Infinite redirect loop | ProtectedRoute misconfigured | Verify `isAuthenticated` state is updated correctly |
| Token not sent to backend | localStorage key mismatch | Ensure key is "accessToken" in both contexts |

---

## Next Steps for Production

1. **Add Environment Variables**:
   - Move API URL to `.env` file
   - Use different URLs for dev/prod

2. **Improve Error Handling**:
   - Show user-friendly error messages
   - Add error boundaries for components

3. **Add Loading States**:
   - Loading spinner during login/fetch
   - Disable buttons while loading

4. **Security Enhancements**:
   - Add CSRF protection token
   - Implement request timeout
   - Add rate limiting detection

5. **User Experience**:
   - Add "Remember me" checkbox
   - Show password strength indicator
   - Add form validation before submission
   - Show countdown for session expiry

6. **Testing**:
   - Unit tests for context functions
   - Integration tests for login flow
   - End-to-end tests for protected routes

7. **Monitoring**:
   - Error tracking (Sentry, LogRocket)
   - Performance monitoring
   - User analytics
