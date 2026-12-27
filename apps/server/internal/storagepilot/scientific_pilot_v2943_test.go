package storagepilot
import (
 "bytes"; "crypto/ed25519"; "crypto/rand"; "crypto/sha256"; "encoding/hex"; "net/http"; "net/http/httptest"; "io"; "os"; "path/filepath"; "testing"; "time"
 "github.com/BioinformaticaUDESC/labio-server/internal/operationintent"
 "github.com/BioinformaticaUDESC/labio-server/internal/storageauth"
)
func TestScientificStorageV2943(t *testing.T) {
 w:=os.Getenv("LABIO_WORK"); if w=="" {t.Skip("pilot only")}; dir:=filepath.Join(w,"storage-pilot"); if e:=os.Mkdir(dir,0700); e!=nil {t.Fatal(e)}
 key:=make([]byte,32); if _,e:=rand.Read(key);e!=nil {t.Fatal(e)}; kp:=filepath.Join(dir,"root.key"); if e:=os.WriteFile(kp,key,0600);e!=nil {t.Fatal(e)}
 a,ap,e:=ed25519.GenerateKey(rand.Reader);if e!=nil {t.Fatal(e)}; b,bp,e:=ed25519.GenerateKey(rand.Reader);if e!=nil {t.Fatal(e)}
 cfg:=Config{Root:filepath.Join(dir,"objects"),RootKeyFile:kp,AccessPublicKey:hex.EncodeToString(a),IntentPublicKey:hex.EncodeToString(b),Audience:"pilot-node"}
 p,e:=Open(cfg);if e!=nil {t.Fatal(e)}; defer p.Close(); srv:=httptest.NewServer(p.Handler);defer srv.Close()
 lease,e:=os.ReadFile(filepath.Join(w,"lease.txt"));if e!=nil {t.Fatal(e)}
 recovered:=filepath.Join(w,"verified");if e=os.Mkdir(recovered,0700);e!=nil {t.Fatal(e)}
 for _,name:=range []string{"output.fastq","fastp.json","fastp.html"} {
 data,e:=os.ReadFile(filepath.Join(w,name));if e!=nil {t.Fatal(e)}; sum:=sha256.Sum256(data); now:=time.Now().UTC(); obj:=name
 token:=func(perm storageauth.Permission)string {id,e:=storageauth.NewTokenID();if e!=nil {t.Fatal(e)}; tok,e:=storageauth.Sign(ap,storageauth.Claims{Version:storageauth.TokenVersion,Issuer:storageauth.Issuer,Audience:cfg.Audience,Subject:"pilot-researcher",OwnerID:"pilot-owner",ProjectID:string(lease),ObjectID:obj,Permission:perm,IssuedAt:now.Unix(),NotBefore:now.Unix(),ExpiresAt:now.Add(time.Minute).Unix(),TokenID:id});if e!=nil {t.Fatal(e)};return tok}
 op,e:=operationintent.NewOperationID();if e!=nil {t.Fatal(e)};res,e:=operationintent.NewOperationID();if e!=nil {t.Fatal(e)}
 intent,e:=operationintent.Sign(bp,operationintent.Intent{Version:operationintent.Version,Issuer:operationintent.Issuer,OperationID:op,ReservationID:res,Subject:"pilot-researcher",OwnerID:"pilot-owner",ProjectID:string(lease),ObjectID:obj,NodeID:cfg.Audience,Action:operationintent.Upload,ExpectedSHA256:hex.EncodeToString(sum[:]),ExpectedBytes:uint64(len(data)),MaxBytes:1024*1024,RetentionSeconds:3600,PricingVersion:"experimental-v1",IssuedAt:now.Unix(),ExpiresAt:now.Add(time.Hour).Unix()});if e!=nil {t.Fatal(e)}
 path:=srv.URL+"/v1/storage/objects/pilot-owner/"+string(lease)+"/"+obj
 req,e:=http.NewRequest("PUT",path,bytes.NewReader(data));if e!=nil {t.Fatal(e)};req.Header.Set("Authorization","Bearer "+token(storageauth.Write));req.Header.Set("Content-Type","application/octet-stream");req.Header.Set("X-Labio-Operation-Intent",intent);req.Header.Set("X-Labio-Retention-Seconds","3600")
 r,e:=srv.Client().Do(req);if e!=nil {t.Fatal(e)};r.Body.Close();if r.StatusCode!=201 {t.Fatal("upload",r.StatusCode)}
 req,e=http.NewRequest("GET",path+"/download",nil);if e!=nil {t.Fatal(e)};req.Header.Set("Authorization","Bearer "+token(storageauth.Read));r,e=srv.Client().Do(req);if e!=nil {t.Fatal(e)};got,e:=io.ReadAll(io.LimitReader(r.Body,1024*1024+1));r.Body.Close();if e!=nil||r.StatusCode!=200||!bytes.Equal(got,data) {t.Fatal("recovery",r.StatusCode,e)};if e=os.WriteFile(filepath.Join(recovered,name),got,0600);e!=nil {t.Fatal(e)}
 }
}
