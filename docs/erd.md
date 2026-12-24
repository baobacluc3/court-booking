# ERD

```mermaid
erDiagram
    users ||--o{ refresh_tokens : "có"

    users {
        uuid id PK
        varchar email UK "chữ thường"
        varchar password_hash "argon2id"
        varchar full_name
        enum role "USER, OWNER, ADMIN"
        timestamptz created_at
        timestamptz updated_at
    }

    refresh_tokens {
        uuid id PK
        uuid user_id FK
        uuid family_id "một lần đăng nhập là một family"
        varchar token_hash UK "SHA-256"
        timestamptz expires_at
        timestamptz revoked_at "null: chưa thu hồi"
        timestamptz created_at
    }
```
