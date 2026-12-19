import {createRemoteJWKSet,jwtVerify} from 'jose'

let jwks,issuer
// Static assets can place an internal router in front of the Worker. Only trust
// the platform's verified context or a signed assertion for this application.
export async function authorized(req,env,ctx){
  if(ctx?.access)return true
  const jwt=req.headers.get('Cf-Access-Jwt-Assertion')
  const team=env.ACCESS_TEAM,audience=env.ACCESS_AUD
  if(!jwt||!audience||!team||!/^[a-z0-9-]+$/.test(team))return false
  const url='https://'+team+'.cloudflareaccess.com'
  if(issuer!==url){
    issuer=url
    jwks=createRemoteJWKSet(new URL(url+'/cdn-cgi/access/certs'))
  }
  try{
    await jwtVerify(jwt,jwks,{issuer:url,audience,algorithms:['RS256'],requiredClaims:['exp']})
    return true
  }catch{return false}
}
