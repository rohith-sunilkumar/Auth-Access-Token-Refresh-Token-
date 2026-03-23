# Backend - Auth Server Documentation

## Overview
This is a Node.js/Express backend authentication server that implements JWT-based authentication with access and refresh tokens. It uses MongoDB for data persistence and bcryptjs for password hashing.

## Tech Stack
- **Framework**: Express.js (v5.2.1)
- **Database**: MongoDB with Mongoose (v9.3.1)
- **Authentication**: JWT (JSON Web Tokens) - jsonwebtoken (v9.0.3)
- **Password Security**: bcryptjs (v3.0.3)
- **CORS**: Cross-Origin Resource Sharing enabled
- **Cookie Management**: cookie-parser (v1.4.7)
- **Environment Variables**: dotenv (v17.3.1)

## Project Structure

```
server/
├── server.js                 # Main entry point
├── package.json              # Dependencies and scripts
├── config/
│   └── db.js                # MongoDB connection
├── controllers/
│   └── authController.js    # Authentication logic
├── middleware/
│   └── authMiddleware.js    # JWT verification middleware
├── models/
│   └── userModel.js         # User database schema
├── routes/
│   └── authRoutes.js        # API routes definition
└── utils/
    └── generateToken.js     # JWT token generation
```

## File Documentation

### 1. **server.js** - Main Application Entry Point
**Purpose**: Initializes the Express server, configures middleware, sets up routes, and connects to MongoDB.

**Key Functions**:
- Sets up Express app with essential middleware (JSON parsing, CORS, cookie parsing)
- Establishes CORS connection with frontend (`http://localhost:5173`)
- Routes all `/api/auth` requests to auth routes
- Defines a protected test route (`/api/protected`) that requires valid JWT token
- Connects to MongoDB and starts server on specified port

**Environment Variables Required**:
- `PORT` - Server port (e.g., 3000)
- `MONGO_URL` - MongoDB connection string
- `ACCESS_TOKEN_SECRET` - Secret key for access token signing
- `REFRESH_TOKEN_SECRET` - Secret key for refresh token signing

**Code Flow**:
1. Load environment variables via dotenv
2. Initialize express app
3. Apply middleware for CORS, JSON parsing, cookies
4. Register routes
5. Verify database connection and start server

---

### 2. **config/db.js** - Database Connection
**Purpose**: Manages MongoDB connection and handles connection errors.

**Key Function**:
- `connectDB()` - Async function that establishes MongoDB connection
  - Uses Mongoose to connect to MongoDB via `process.env.MONGO_URL`
  - Logs success message on connection or exits process on failure
  - Called during server initialization to ensure database is available

**Why It's Needed**:
- Centralizes database connection logic
- Gracefully handles connection errors
- Ensures server only starts after DB is ready

---

### 3. **models/userModel.js** - User Database Schema
**Purpose**: Defines the structure of user documents in MongoDB.

**Schema Fields**:
- `name` (String, Required) - User's full name
- `email` (String, Unique) - User's email (must be unique)
- `password` (String) - Hashed password (never stored in plain text)
- `refreshToken` (String) - Stores the refresh token for token rotation
- `timestamps` (Auto) - Automatically adds `createdAt` and `updatedAt` fields

**Why It's Needed**:
- Defines what data can be stored for each user
- Ensures data validation and consistency
- Indexes email for quick lookups
- Tracks when users are created/modified

---

### 4. **controllers/authController.js** - Authentication Business Logic
**Purpose**: Contains all authentication-related functions.

#### **Function: `register(req, res)`**
**What it does**: Creates a new user account.

**Parameters**:
- `req.body.name` - User's name
- `req.body.email` - User's email
- `req.body.password` - User's password (plain text)

**Process**:
1. Extract name, email, password from request body
2. Check if user already exists with that email
3. If exists, return 400 error "User exists"
4. If not, hash the password using bcryptjs with 10 salt rounds
5. Create new user in database with hashed password
6. Return success message

**Why Hashing**: Passwords must be hashed so if database is breached, passwords aren't exposed in plain text.

---

#### **Function: `login(req, res)`**
**What it does**: Authenticates user and returns access token, stores refresh token in cookie.

**Parameters**:
- `req.body.email` - User's email
- `req.body.password` - User's password

**Process**:
1. Find user by email in database
2. If not found, return error "Invalid credentials"
3. Compare provided password with stored hashed password using bcryptjs
4. If mismatch, return error "Invalid credentials"
5. Generate new access token (short-lived, expires in minutes)
6. Generate new refresh token (long-lived, expires in days)
7. Store refresh token in user document in database
8. Set refresh token as httpOnly cookie (for security)
9. Return access token to frontend (stored in localStorage)

**Why Two Tokens**:
- **Access Token**: Used for API requests, short expiration (security)
- **Refresh Token**: Used to get new access tokens, long expiration (convenience)

**Why httpOnly Cookie for Refresh Token**: 
- Prevents XSS attacks from stealing the token via JavaScript

---

#### **Function: `refresh(req, res)`**
**What it does**: Exchanges valid refresh token for new access token (token rotation).

**Parameters**:
- `req.cookies.refreshToken` - Refresh token from HTTP-only cookie

**Process**:
1. Extract refresh token from cookies
2. If no token exists, return 401 error
3. Verify refresh token signature using JWT secret
4. Find user associated with the token
5. Check if token in cookie matches token stored in database
6. If mismatch, return 403 error (prevents stolen token reuse)
7. Generate new access token
8. Generate new refresh token (optional but recommended)
9. Store new refresh token in database
10. Set new refresh token as cookie
11. Return new access token to frontend

**Why Token Rotation**:
- If an old access token is compromised, it will be automatically refreshed and old token invalidated
- Ensures users can't use stolen tokens indefinitely

---

#### **Function: `logout(req, res)`**
**What it does**: Invalidates user's refresh token and clears the refresh cookie.

**Parameters**:
- `req.cookies.refreshToken` - Refresh token to invalidate

**Process**:
1. Get refresh token from cookies
2. Find user with this refresh token
3. Set that user's refresh token to `null` in database
4. Clear the refreshToken cookie from browser
5. Return success message

**Why It's Needed**:
- Prevents refreshing tokens after logout
- Clears cookies on browser
- Invalidates token on server side

---

### 5. **middleware/authMiddleware.js** - JWT Verification
**Purpose**: Protects routes by verifying valid JWT access token in request headers.

#### **Function: `protect(req, res, next)`**
**What it does**: Middleware that checks if request has valid access token.

**Parameters**:
- `req.headers.authorization` - Authorization header with format "Bearer <token>"

**Process**:
1. Check if Authorization header exists and starts with "Bearer "
2. If missing or invalid, return 401 "Not authorized"
3. Extract token from header (everything after "Bearer ")
4. Verify token signature using JWT secret
5. If verification succeeds, extract userId from token and attach to `req.user`
6. Call `next()` to proceed to route handler
7. If verification fails, return 401 "Token invalid"

**Why Middleware Pattern**:
- Reusable across multiple routes
- Ensures only valid requests reach protected endpoints
- Centralized verification logic

**Example Usage**:
```javascript
app.get("/api/protected", protect, (req, res) => {
  res.json({ msg: "This is protected data", userId: req.user });
});
```

---

### 6. **routes/authRoutes.js** - API Routes Definition
**Purpose**: Defines all authentication-related API endpoints.

**Routes**:
- `POST /api/auth/register` - Calls `register()` controller
- `POST /api/auth/login` - Calls `login()` controller
- `POST /api/auth/refresh` - Calls `refresh()` controller
- `POST /api/auth/logout` - Calls `logout()` controller

**Why Separate File**:
- Centralizes route definitions
- Keeps server.js clean
- Easy to add new routes or modify existing ones

---

### 7. **utils/generateToken.js** - Token Generation
**Purpose**: Helper functions to generate JWT tokens with consistent configuration.

#### **Function: `generateAccessToken(userId)`**
**What it does**: Creates a short-lived JWT access token.

**Parameters**:
- `userId` - MongoDB user ID

**Returns**: 
- Signed JWT token containing userId

**Configuration**:
- Secret: `process.env.ACCESS_TOKEN_SECRET`
- Expiration: `process.env.ACCESS_TOKEN_EXPIRE` (typically 15-30 minutes)

**Purpose of Expiration**:
- If token is stolen, attacker can only use it for a short time
- Minimizes damage from token compromise

---

#### **Function: `generateRefreshToken(userId)`**
**What it does**: Creates a long-lived JWT refresh token.

**Parameters**:
- `userId` - MongoDB user ID

**Returns**: 
- Signed JWT token containing userId

**Configuration**:
- Secret: `process.env.REFRESH_TOKEN_SECRET`
- Expiration: `process.env.REFRESH_TOKEN_EXPIRE` (typically 7-30 days)

**Purpose of Longer Expiration**:
- Allows users to stay logged in without requiring frequent re-authentication
- Used to obtain new access tokens

---

## Authentication Flow

### Registration Flow
```
User submits (name, email, password)
    ↓
Controller checks if email exists
    ↓
Hash password with bcryptjs
    ↓
Create user in MongoDB
    ↓
Return success message
```

### Login Flow
```
User submits (email, password)
    ↓
Find user by email
    ↓
Compare password with hashed password
    ↓
Generate Access Token & Refresh Token
    ↓
Store Refresh Token in DB & Cookie
    ↓
Return Access Token to frontend
```

### Protected Route Flow
```
Frontend sends request with "Bearer <accessToken>"
    ↓
Middleware verifies JWT signature
    ↓
Extract userId from token
    ↓
Allow request to proceed
    ↓
Route handler executes with req.user = userId
```

### Token Refresh Flow
```
Frontend receives 401 error on API call
    ↓
Frontend sends Refresh Token (in httpOnly cookie)
    ↓
Backend verifies refresh token
    ↓
Backend generates new Access Token
    ↓
Return new Access Token to frontend
    ↓
Frontend retries original request with new token
```

### Logout Flow
```
User clicks logout
    ↓
Frontend sends logout request
    ↓
Backend finds user by refresh token
    ↓
Clear refresh token from database
    ↓
Clear cookie from browser
    ↓
Frontend clears localStorage
    ↓
Redirect to login page
```

---

## Environment Variables (.env)

Create a `.env` file in the server root with:

```
PORT=3000
MONGO_URL=mongodb://localhost:27017/auth-db
ACCESS_TOKEN_SECRET=your_access_token_secret_key_here_min_32_chars
REFRESH_TOKEN_SECRET=your_refresh_token_secret_key_here_min_32_chars
ACCESS_TOKEN_EXPIRE=15m
REFRESH_TOKEN_EXPIRE=7d
```

---

## Security Features Implemented

1. **Password Hashing**: Passwords are hashed with bcryptjs (10 salt rounds) before storage
2. **JWT Tokens**: Stateless authentication using signed tokens
3. **Token Rotation**: Refresh tokens are regenerated on each refresh
4. **Token Storage**: Refresh tokens stored in httpOnly cookies (not accessible via JavaScript)
5. **Request Verification**: All protected routes verify token signature
6. **CORS Enabled**: Only frontend URL can make cross-origin requests
7. **Database Validation**: Email uniqueness enforced at database level

---

## Installation & Running

```bash
# Install dependencies
npm install

# Create .env file with environment variables
# Configure MONGO_URL to point to your MongoDB instance

# Start server
npm start

# With nodemon for development
npx nodemon server.js
```

---

## API Endpoints Summary

| Method | Endpoint | Body | Response | Status |
|--------|----------|------|----------|--------|
| POST | `/api/auth/register` | {name, email, password} | {msg: "User registered"} | 200/400 |
| POST | `/api/auth/login` | {email, password} | {accessToken} | 200/400 |
| POST | `/api/auth/refresh` | {} | {accessToken} | 200/401/403 |
| POST | `/api/auth/logout` | {} | {msg: "Logged out"} | 200 |
| GET | `/api/protected` | Header: Authorization | {msg, userId} | 200/401 |

---

## Common Issues & Solutions

**Issue**: "MongoDB connected" not showing
- **Solution**: Check MONGO_URL in .env file and ensure MongoDB service is running

**Issue**: "Token invalid" on protected routes
- **Solution**: Ensure ACCESS_TOKEN_SECRET matches between token generation and verification

**Issue**: CORS errors
- **Solution**: Frontend must be running on `http://localhost:5173` (or update CORS origin in server.js)

**Issue**: Refresh token not working
- **Solution**: Ensure cookies are enabled, check that refresh token is stored in database

---

## Next Steps for Production

1. Set `secure: true` in cookie options (requires HTTPS)
2. Use environment-specific configurations
3. Implement rate limiting to prevent brute force attacks
4. Add email verification for registration
5. Add password reset functionality
6. Implement logging and monitoring
7. Use HTTPS/TLS for all communications
8. Add input validation and sanitization
9. Implement 2FA (Two-Factor Authentication)
10. Add user roles and permissions system
