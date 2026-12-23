# ShopEase E-commerce Kubernetes demo

Beginner project: static frontend (NGINX) + Node.js/Express API + PostgreSQL.

## Prerequisites
- Docker Desktop with Kubernetes enabled and context `docker-desktop`
- Docker CLI and kubectl
- Git Bash or PowerShell

## Build images locally
From this directory:
```bash
docker build -t ecommerce-backend:v1 ./backend
docker build -t ecommerce-frontend:v1 ./frontend
```
Docker Desktop Kubernetes can use images built into the local Docker engine. Manifests use `imagePullPolicy: IfNotPresent`.

## Deploy
```bash
kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/secret.yaml
kubectl apply -f k8s/postgres.yaml
kubectl get pods -n ecommerce -w
```
Wait until `postgres-0` is Ready, then:
```bash
kubectl apply -f k8s/backend.yaml
kubectl apply -f k8s/frontend.yaml
kubectl get pods -n ecommerce
kubectl get svc -n ecommerce
```

## Open the website
In a terminal:
```bash
kubectl port-forward -n ecommerce service/frontend 8080:80
```
Open http://localhost:8080

The frontend's NGINX server proxies `/api/` to the Kubernetes `backend` Service. The backend connects to the `postgres` Service.

## Test APIs
In another terminal:
```bash
curl http://localhost:8080/api/health
curl http://localhost:8080/api/products
```
Use the web page to add products and place an order. To inspect an order (replace 1 with the returned order ID):
```bash
curl http://localhost:8080/api/orders/1
```

## Troubleshooting
```bash
kubectl get all -n ecommerce
kubectl get pvc -n ecommerce
kubectl describe pod postgres-0 -n ecommerce
kubectl logs postgres-0 -n ecommerce
kubectl logs deployment/backend -n ecommerce
kubectl logs deployment/frontend -n ecommerce
kubectl get events -n ecommerce --sort-by=.lastTimestamp
```
If Pods show `ImagePullBackOff`, check that both images were built locally with the exact tags in the YAML.

## Push to Docker Hub (optional)
Replace `YOUR_DOCKERHUB_USERNAME` with your username:
```bash
docker login
docker tag ecommerce-backend:v1 YOUR_DOCKERHUB_USERNAME/ecommerce-backend:v1
docker tag ecommerce-frontend:v1 YOUR_DOCKERHUB_USERNAME/ecommerce-frontend:v1
docker push YOUR_DOCKERHUB_USERNAME/ecommerce-backend:v1
docker push YOUR_DOCKERHUB_USERNAME/ecommerce-frontend:v1
```
Then change the `image:` fields in `k8s/backend.yaml` and `k8s/frontend.yaml` to those pushed image names and set `imagePullPolicy: IfNotPresent` (or `Always` when using mutable tags).

## Cleanup
```bash
kubectl delete namespace ecommerce
```
This deletes the namespace and its namespaced resources, including the PVC. Depending on the StorageClass reclaim policy, the underlying local volume may also be deleted. Do not run this if you need the database data.
