export interface AddOpenApiGeneratorSchema {
  project?: string;
  input?: 'nest' | 'url' | 'file';
  file?: string;
  dryRun?: boolean;
}
