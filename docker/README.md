# The `docker/` Folder

The `docker/` folder holds the recipe for the sandbox image, and it has just one file, the `Dockerfile`:

```dockerfile
FROM gcc:13
WORKDIR /sandbox