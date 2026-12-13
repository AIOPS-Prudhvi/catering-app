# Spice Route Catering: microservices on AWS EC2

Online catering for weddings, birthdays and other events. Menu: South Indian, North Indian, Chinese, European, other international.

## Architecture

```
Browser ──► WEB EC2 (nginx: frontend + /api proxy)
                │  private network
                ▼
            APP EC2 (Docker): 5 backend services
                │  user-service          Node.js   :3001  → MongoDB
                │  menu-service          Python    :5000  → MongoDB, Redis (cache)
                │  order-service         Java      :8080  → MySQL, RabbitMQ (publish)
                │  payment-service       Node.js   :3002  → MySQL, RabbitMQ (publish), calls order-service
                │  notification-service  Node.js   :3003  → RabbitMQ (consume), Redis (store)
                ▼
            DATA EC2 (Docker): MongoDB 27017 · MySQL 3306 · Redis 6379 · RabbitMQ 5672 (UI 15672)
```

Order flow: browser → order-service saves the order (MySQL) and publishes `order.created` → browser → payment-service saves the payment, marks the order PAID over HTTP and publishes `payment.completed` → notification-service consumes both events and stores them in Redis → the browser shows them.

This is a learning project: payments are simulated, services trust the `userId` the frontend sends, and databases use simple passwords.

## Deployment, step by step

### 1. Security groups (EC2 → Security Groups, default VPC)
| Name | Inbound rules |
|---|---|
| `sg-web` | 80 from anywhere; 22 from My IP |
| `sg-app` | 22 from My IP; 3001, 3002, 3003, 5000, 8080 from `sg-web` |
| `sg-data` | 22 from My IP; 27017, 3306, 6379, 5672 from `sg-app`; 15672 from My IP (optional, RabbitMQ UI) |

### 2. Launch three instances (Ubuntu 22.04, same VPC, one key pair)
| Name | Size | Security group |
|---|---|---|
| `catering-data` | t3.small (2 GB) | `sg-data` |
| `catering-app` | t3.medium (4 GB, Java + 4 services + builds) | `sg-app` |
| `catering-web` | t3.micro | `sg-web` |

Note each instance's **private IP** (and the web instance's public IP).

### 3. Install Docker on all three
```bash
ssh -i your-key.pem ubuntu@<public-ip>
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu && exit      # log in again so the group applies
docker compose version                       # should print a version
```

### 4. Copy the project to all three
```bash
scp -i your-key.pem catering-app.zip ubuntu@<public-ip>:~
ssh -i your-key.pem ubuntu@<public-ip>
sudo apt-get install -y unzip && unzip catering-app.zip && cd catering-app
```
(Or push it to GitHub and `git clone` it on each server.)

### 5. Data server first
```bash
cd ~/catering-app/deploy/data
cp .env.example .env && nano .env          # set passwords
docker compose up -d
docker compose ps                          # 4 containers "running"
```

### 6. App server
```bash
cd ~/catering-app/deploy/app
cp .env.example .env && nano .env          # DATA_HOST = data server PRIVATE IP; same passwords
docker compose up -d --build               # first build takes several minutes (Maven)
docker compose ps
docker compose logs -f order-service       # wait for "Started OrderServiceApplication"
for p in 3001 5000 8080 3002 3003; do curl -s localhost:$p/health; echo; done
```

### 7. Web server
```bash
cd ~/catering-app/deploy/web
cp .env.example .env && nano .env          # APP_HOST = app server PRIVATE IP
docker compose up -d --build
```
Open `http://<web-public-ip>`: register, log in, pick a menu, place the order.

### 8. Verify
- RabbitMQ UI: `http://<data-public-ip>:15672` (needs the 15672 rule), see the `notifications` queue.
- Redis: `docker exec -it data-redis-1 redis-cli -a <password> lrange notifications 0 5`
- MySQL: `docker exec -it data-mysql-1 mysql -uroot -p -e "select * from catering_orders.orders; select * from catering_payments.payments;"`
- Mongo: `docker exec -it data-mongodb-1 mongosh -u root -p <password> --authenticationDatabase admin catering_menu --eval "db.menu.countDocuments()"`

### 9. Troubleshooting
| Symptom | Check |
|---|---|
| Page loads, API calls fail (502) | `APP_HOST` correct? `sg-app` allows the ports from `sg-web`? `docker compose logs` on app server |
| A service keeps restarting | `docker compose logs <service>`: usually wrong `DATA_HOST` or password mismatch |
| Timeout to database | `sg-data` rules, and use the **private** IP |
| Build killed / out of memory | Use t3.medium for the app server |
| Container names differ | `docker ps` shows real names |

### 10. Clean up
Terminate the three instances (and release any Elastic IP) when finished, to stop charges.

## Ideas for practice next
Elastic IP for the web server, a domain with HTTPS (Let's Encrypt), push images to ECR, move MySQL/Mongo to RDS/DocumentDB, add an Application Load Balancer, verify the JWT in each service, CloudWatch logs.
