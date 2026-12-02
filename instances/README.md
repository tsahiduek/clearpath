# Instances

Each target repository is one folder under `instances/<project>/`. A person creates it once:

```bash
npm run init:instance -- \
  --name <project> \
  --fork-url https://github.com/<owner>/<repo> \
  --upstream-url https://github.com/<owner>/<repo> \
  --display-name "<display name>"
```

The folder name is the project name. Config stores repository URLs and the writable repository's default branch. It does not store credentials.

## Demo instance (optional)

Do not commit a filled `instances/medusa/` tree. When someone wants the demo, they run init locally or in a private clone and keep secrets out of git. The URLs are:

| Role | URL |
|------|-----|
| Writable repository (pushes and pull requests) | https://github.com/tsahiduek/medusa |
| Upstream (reference only; never push here) | https://github.com/medusajs/medusa |

ClearPath does not special-case those URLs. Any GitHub repository can be the external app an instance points at. The instance itself is the folder in this repo. Medusa is only the example.

The target checkout stays outside this repository. Never clone it under `instances/`.
