# Instances

Each target repository is one folder under `instances/<project>/`. A person creates it once:

```bash
npm run init:instance -- \
  --name <project> \
  --instance-repo-url https://github.com/<owner>/<repo> \
  --target-repo-url https://github.com/<owner>/<repo> \
  --display-name "<display name>"
```

The folder name is the project name. Config stores repository URLs and the writable repository's default branch. It does not store credentials.

## What an instance points at

The folder `instances/<project>/` is the instance. `<target-repo-url>` is only the external app repo that folder’s config records. Do not commit credentials in an instance folder.

Any GitHub repository can be that external app. ClearPath does not special-case a repository name. The target checkout stays outside this repository. Never clone it under `instances/`.
