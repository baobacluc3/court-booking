# ERD

```mermaid
erDiagram
    users ||--o{ refresh_tokens : "có"
    users ||--o{ courts : "sở hữu"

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

    courts {
        uuid id PK
        uuid owner_id FK
        varchar name
        enum sport "FOOTBALL, BADMINTON, TENNIS, PICKLEBALL"
        varchar district
        varchar address
        int price_per_hour "VND, > 0"
        time open_time "giờ Việt Nam"
        time close_time "sau open_time, tối đa 24:00"
        boolean is_active "false: đã ẩn"
        timestamptz created_at
        timestamptz updated_at
    }
```
