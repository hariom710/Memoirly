# 🔐 CipherLog (Secure Diary)

> **A Zero-Knowledge Personal Journaling Platform.**
> *Your thoughts are yours alone. Encrypted client-side before they ever leave your device.*

![Build Status](https://img.shields.io/badge/build-passing-brightgreen)
![Python](https://img.shields.io/badge/Python-3.11+-3776AB?logo=python&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-blue)
![Deployed](https://img.shields.io/badge/Deployed-Railway-0B0D0E?logo=railway)

---

## 📖 About The Project

**CipherLog** is a web-based diary application built with privacy as the absolute priority. Unlike standard note-taking apps that store your data as plain text, CipherLog employs a **Zero-Knowledge Architecture**.

Every entry you write is encrypted using **AES-256** encryption. The encryption key is derived dynamically from your password and a unique salt (`PBKDF2HMAC`). This means the server (and the database administrator) **never sees your raw text** and **never stores your encryption key**.

### ✨ Key Features

* **🛡️ Military-Grade Encryption:** Data is stored as unreadable ciphertext (AES-256/Fernet).
* **🚫 Zero-Knowledge:** Even if the database is leaked, the data remains unreadable without the user's password.
* **📧 Verified Identities:** SMTP Email Verification flow prevents spam accounts.
* **📅 Interactive UI:** A modern glassmorphism interface with a dynamic calendar that tracks writing habits.
* **⚡ Production Ready:** Optimized for split-stack deployment (Railway Compute + Neon PostgreSQL).

---

## 🛠️ Tech Stack

### Backend
* **Python (Flask):** Core application framework.
* **Gunicorn:** Production WSGI server.
* **Cryptography:** Library for AES encryption and key derivation.
* **SQLAlchemy:** ORM for secure database interactions.

### Database
* **PostgreSQL (Neon Tech):** Serverless, scalable cloud database.

### Frontend
* **Bootstrap 5:** Responsive, mobile-friendly UI.
* **Vanilla JS:** Async data fetching (AJAX) and calendar logic.

### DevOps
* **Railway:** Cloud hosting platform.
* **uv:** Ultra-fast Python package and environment manager.

---

## 🚀 Getting Started Locally

Follow these steps to run the app on your own machine.

### Prerequisites
* Python 3.8+
* `uv` installed (or use standard `pip`)

### 1. Clone the Repo
```bash
git clone https://github.com/jnvw/encripted-daily-dairy.git
cd encripted-daily-dairy
```
uv venv
# Activate it:
# Windows
.venv\Scripts\activate
# Mac/Linux
source .venv/bin/activate

# install dependency 
```uv pip install -r requirements.txt```
# run app
```python app.run```
